// SPDX-License-Identifier: AGPL-3.0-only
// העורך מזהה עברית לפי האותיות, ולא כותב בקובץ את הסימון של Word לכתיבה מימין לשמאל (w:rtl).
// בלי הסימון Word מסדר משמאל לימין את הקטעים שבין מספרי הערות, והמילים מתחלפות. הסימון נוסף רק לקובץ: המסמך הפתוח ורשימת הביטול לא משתנים
(function (window) {
	'use strict';

	const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/,
		LETTER = /\p{L}/u;

	/** הכיוון של האות הראשונה ושל האחרונה בקטע, והאם יש בו עברית ותווים אחרים */
	const describe = run => {
		const out = { run, first: '', last: '', hebrew: false, signs: false };
		for (const item of run.Content) {
			if (item.Type !== para_Text) continue;
			const c = String.fromCodePoint(item.Value),
				side = RTL.test(c) ? 'r' : LETTER.test(c) ? 'l' : '';
			if (!side) out.signs = true;
			else {
				out.first ||= side;
				out.last = side;
				out.hebrew ||= side === 'r';
			}
		}
		return out;
	};

	// קטע בלי אותיות שעוד לא סומן ככתב מורכב: הסימון היה מחליף את העיצוב שלו בעיצוב של העברית.
	// לרווח ולמספר של הערה זה לא משנה דבר, כשההדגשה, הנטייה והגודל שווים
	const safe = ({ run, signs }) => {
		const pr = run.Get_CompiledPr(false);
		return pr.CS || (!signs && pr.Bold === pr.BoldCS && pr.Italic === pr.ItalicCS && pr.FontSize === pr.FontSizeCS);
	};

	const unmarked = p => {
		const runs = [],
			own = p.isRtlDirection() ? 'r' : 'l';
		p.CheckRunContent(run => {
			if (run.Content.length && !run.IsMathRun()) runs.push(describe(run));
			return false;
		});
		let after = own;
		for (let i = runs.length - 1; i >= 0; i--) {
			runs[i].after = after;
			after = runs[i].first || after;
		}
		let before = own;
		return runs
			.filter(r => {
				const prev = before;
				before = r.last || before;
				if (r.first) return r.hebrew;
				// סימן או מספר שייך לכיוון של מה שמשני צדדיו, ואם הם שונים – לכיוון הפסקה. מספר אחרי אות לועזית נשאר איתה
				return (prev === r.after ? prev : r.signs && prev === 'l' ? 'l' : own) === 'r' && safe(r);
			})
			.map(r => r.run)
			.filter(run => undefined === run.Pr.RTL || null === run.Pr.RTL);
	};

	/** מריץ את הכתיבה לקובץ כשכל קטע עברי מסומן, ומחזיר את המסמך למה שהיה */
	const marked = (doc, write) => {
		const changed = [];
		try {
			for (const p of doc.GetAllParagraphs({ All: true })) for (const run of unmarked(p)) changed.push([run, run.Pr.RTL]);
			for (const [run] of changed) run.Pr.RTL = true;
			return write();
		} finally {
			for (const [run, was] of changed) run.Pr.RTL = was;
		}
	};

	// כאן עוברות כל הדרכים אל קובץ: שמירה, גיבוי, והורדה בסוג אחר
	const Writer = AscCommonWord.BinaryFileWriter;
	AscCommonWord.BinaryFileWriter = function (doc, ...rest) {
		const writer = new Writer(doc, ...rest),
			write = writer.Write;
		writer.Write = (...how) => marked(doc, () => write.apply(writer, how));
		return writer;
	};
})(window);
