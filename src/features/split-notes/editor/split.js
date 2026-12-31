// SPDX-License-Identifier: AGPL-3.0-only
// מסמך Word שלא נכתב ברושם: כל ההערות באותו סגנון, אבל לפעמים רואים שהן מכמה מערכות – ציון אחר, צבע, גופן, או סוגריים בתחילת ההערה.
// כאן רק קוראים את הסימנים ומעבירים הערות; מה מהם באמת מבדיל בין מערכות נקבע בחלון (window/split.js)
(function (window) {
	'use strict';

	const api = window['RoshemEditor'];
	const logic = () => Asc.editor.WordControl.m_oLogicDocument;
	const hex = c => (c && !c.Auto ? '#' + [c.r, c.g, c.b].map(v => v.toString(16).padStart(2, '0')).join('') : '');

	/** הטקסט שאחרי הציון, והקטע הראשון שיש בו אותיות */
	const firstOf = note => {
		const p = note.GetFirstParagraph();
		if (!p) return { text: '', run: null };
		let run = null;
		p.CheckRunContent(r => {
			if (!run && /[^\s]/.test(r.GetText ? r.GetText() : '') && !r.Content.some(x => x.Type === para_FootnoteRef)) run = r;
		});
		return { text: (p.GetText({ Numbering: false }) || '').replace(/^[\s\u0002\ufffc]+/, ''), run };
	};
	/** ציון שהוקלד ביד במקום המספר: הקטע שאחרי ההפניה, באותו עיצוב עילי */
	const typedMark = ref => {
		const p = ref.GetParagraph(),
			runs = [];
		p.CheckRunContent(r => {
			runs.push(r);
		});
		const next = runs[runs.indexOf(ref) + 1],
			own = ref.Content.filter(x => x.Type === para_Text).map(x => String.fromCodePoint(x.Value)).join('');
		return own || (next ? next.Content.filter(x => x.Type === para_Text).slice(0, 4).map(x => String.fromCodePoint(x.Value)).join('') : '');
	};

	/** מה שרואים בכל הערת שוליים שעוד לא שייכת למערכת של רושם */
	api['noteSigns'] = () => {
		const doc = logic(),
			styles = doc.GetStyles();
		return doc.GetFootnotesList(null, null).map(note => {
			const run = note.GetRef()?.GetRun(),
				ref = run?.Get_CompiledPr(false),
				{ text, run: first } = firstOf(note),
				pr = first?.Get_CompiledPr(false),
				style = api.systemOf(note);
			return {
				'id': note.GetId(),
				'style': style === styles.GetDefaultFootnoteText() ? '' : styles.Get_Name(style) || '',
				'mark': note.IsCustomMarkFollows() && run ? typedMark(run) : '',
				'markColor': hex(ref?.Color),
				'markFont': ref?.RFonts.CS?.Name || '',
				'color': hex(pr?.Color),
				'font': pr?.RFonts.CS?.Name || '',
				'size': pr?.FontSizeCS || 0,
				'bold': !!pr?.BoldCS,
				'text': text.slice(0, 60)
			};
		});
	};

	/** @param {any[]} jobs לכל קבוצה: to – מזהה של מערכת, או new עם name ו־color; notes – ההערות. פעולה אחת, ולכן ביטול אחד מחזיר הכול */
	api['splitNotes'] = jobs => {
		const doc = logic(),
			styles = doc.GetStyles();
		if (doc.IsSelectionLocked(AscCommon.changestype_Document_Content)) return 0;
		const to = {};
		let done = 0;
		doc.StartAction(AscDFH.historydescription_Document_SetParagraphStyle);
		try {
			for (const job of jobs) {
				const id = job['to'] === 'new' ? api.newSystem({ 'name': job['name'], 'color': job['color'] }) : job['to'];
				for (const n of job['notes']) to[n] = id;
			}
			for (const note of doc.GetFootnotesList(null, null)) {
				const id = to[note.GetId()];
				if (!id || id === api.systemOf(note)) continue;
				const color = styles.Get_Pr(id, styletype_Paragraph).TextPr.Color;
				for (const p of note.GetAllParagraphs()) p.Style_Add(id);
				note.GetRef()?.GetRun()?.Set_Color(color ? color.Copy() : undefined);
				done++;
			}
		} finally {
			api.recount();
			doc.Recalculate();
			doc.UpdateInterface();
			doc.FinalizeAction();
		}
		Asc.editor.GenerateStyles();
		return done;
	};
})(window);
