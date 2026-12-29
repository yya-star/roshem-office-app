// SPDX-License-Identifier: AGPL-3.0-only
// מה שהעימוד צריך ואין לו מקום משלו בקובץ Word: ליטוש של פסקה, וערכים למפתח העניינים.
// הליטוש נשמר בסימנייה מוסתרת בתחילת הפסקה: היא נעה איתה, נמחקת איתה, נכנסת להיסטוריה, ו־Word משאיר אותה כמו שהיא.
// ערך למפתח הוא שדה XE, כמו ב־Word, ולכן גם Word יודע לבנות ממנו מפתח
(function (window) {
	'use strict';

	const api = window['RoshemEditor'];
	const logic = () => Asc.editor.WordControl.m_oLogicDocument;
	const PREFIX = '_roshem_';

	const isMark = x => x.Type === para_Bookmark && x.GetBookmarkName().startsWith(PREFIX);

	/** ‎_roshem_k3f9a_n2_tm6 ← { n: 2, t: -6 }; בשם של סימנייה מותרים רק אותיות, ספרות וקו תחתון */
	const parse = name => {
		const out = {};
		for (const code of name.slice(PREFIX.length).split('_').slice(1)) {
			const m = /^([a-z])(m?)(\d{1,3})$/.exec(code);
			if (m) out[m[1]] = (m[2] ? -1 : 1) * +m[3];
		}
		return out;
	};
	const nameOf = values =>
		PREFIX +
		Math.random().toString(36).slice(2, 7).padEnd(5, '0') +
		Object.keys(values)
			.map(k => '_' + k + (values[k] < 0 ? 'm' : '') + Math.abs(values[k]))
			.join('');

	/** @returns {any} הליטוש של הפסקה, או null */
	api.readMarks = p => {
		for (const x of p.Content) if (isMark(x) && x.IsStart()) return parse(x.GetBookmarkName());
		return null;
	};

	const write = (p, values) => {
		for (let i = p.Content.length; i--; ) if (isMark(p.Content[i])) p.Remove_FromContent(i, 1);
		const kept = {};
		for (const k in values) if (values[k]) kept[k] = values[k];
		if (Object.keys(kept).length) p.AddBookmarkAtBegin(nameOf(kept));
	};

	const bodyOf = p => p && p.Parent instanceof CDocument;
	const picked = () => {
		const doc = logic();
		if (doc.GetDocPosType() !== docpostype_Content) return [];
		const list = doc.IsSelectionUse() ? doc.GetCurrentParagraph(false, true) : [doc.GetCurrentParagraph()];
		return (Array.isArray(list) ? list : [list]).filter(bodyOf);
	};
	const act = run => {
		const doc = logic();
		if (!doc.CanEdit()) return false;
		doc.StartAction(AscDFH.historydescription_Document_AddBookmark);
		try {
			run(doc);
		} finally {
			doc.Recalculate();
			doc.FinalizeAction();
		}
		doc.UpdateInterface();
		return true;
	};

	/** הפסקאות שבסמן או בסימון; ערכים שאינם שווים בכולן לא מוחזרים */
	api['polished'] = () => {
		const list = picked();
		if (!list.length) return null;
		const all = list.map(p => api.readMarks(p) || {}),
			same = {};
		for (const k in all[0]) if (all.every(v => v[k] === all[0][k])) same[k] = all[0][k];
		return { 'id': list[0].GetId(), 'count': list.length, 'values': same, 'text': api.readText(list[0], false, null, [], 0).slice(0, 60) };
	};

	/** @param {any} values מה לשנות; 0 מסיר @param {string} [id] פסקה אחת, במקום אלה שבסמן */
	api['polish'] = (values, id) => {
		const one = id && AscCommon.g_oTableId.Get_ById(id),
			list = id ? [one].filter(bodyOf) : picked();
		if (!list.length) return false;
		return act(() => {
			for (const p of list) write(p, { ...api.readMarks(p), ...values });
		});
	};

	/** כל הפסקאות שיש בהן ליטוש */
	api['polishes'] = () =>
		logic()
			.Content.filter(p => p instanceof Paragraph && api.readMarks(p))
			.map(p => ({ 'id': p.GetId(), 'values': api.readMarks(p), 'text': api.readText(p, false, null, [], 0).slice(0, 80) }));
	api['polishClear'] = () => act(doc => doc.Content.forEach(p => p instanceof Paragraph && api.readMarks(p) && write(p, {})));

	// ---------- מפתח ----------
	const quote = t => t.replace(/[\\":]/g, '\\$&');
	const plain = t => t.replace(/\\(.)/g, '$1');
	/** ‎XE "ערך:ערך משנה" \t "ראה …" */
	api.termOf = code => {
		const m = /^\s*XE\s+"((?:[^"\\]|\\.)*)"(.*)$/i.exec(code);
		if (!m) return null;
		const [term, ...sub] = m[1].match(/(?:[^:\\]|\\.)+/g) || [''],
			see = /\\t\s+"((?:[^"\\]|\\.)*)"/i.exec(m[2]);
		return { 'term': plain(term).trim(), 'sub': plain(sub.join(':')).trim(), 'see': see ? plain(see[1]).trim().replace(/^ראה\s+/, '') : '' };
	};

	/** עובר על השדות שבפסקה: הקוד, ואיפה כל פריט שלו */
	const fields = (p, visit) => {
		const open = [];
		p.CheckRunContent(run => {
			run.Content.forEach((item, i) => {
				if (item.Type === para_FieldChar && item.IsBegin()) open.push({ code: '', items: [], done: false });
				for (const f of open) f.items.push([run, i]);
				const f = open[open.length - 1];
				if (item.Type === para_InstrText && f && !f.done) f.code += String.fromCodePoint(item.Value);
				if (item.Type !== para_FieldChar || !f) return;
				if (item.IsSeparate()) f.done = true;
				if (item.IsEnd()) visit(open.pop());
			});
			return false;
		});
	};
	const everywhere = () => {
		const doc = logic(),
			out = [];
		for (const x of doc.Content) out.push(...(x instanceof Paragraph ? [x] : x.GetAllParagraphs()));
		for (const note of doc.GetFootnotesList(null, null)) out.push(...note.GetAllParagraphs());
		return out;
	};

	/** @returns {any[]} הערכים שמסומנים בחיבור */
	api['terms'] = () => {
		const out = [];
		for (const p of everywhere())
			fields(p, f => {
				const t = api.termOf(f.code);
				if (t) out.push({ ...t, 'id': p.GetId() });
			});
		return out;
	};

	/** @param {any[]} places id, unit – לאן להוסיף, לפי סדר החיבור */
	api['addTerm'] = (places, term) => {
		const code = ` XE "${quote(term['term'])}${term['sub'] ? ':' + quote(term['sub']) : ''}"${term['see'] ? ` \\t "${quote('ראה ' + term['see'])}"` : ''} `;
		return act(doc => {
			for (let i = places.length; i--; ) {
				const at = api.placeOf(places[i]);
				if (!at) continue;
				const parent = at.run.GetParent(),
					pos = at.run.GetPosInParent(parent),
					run = new ParaRun(at.p, false);
				at.run.Split2(at.index, parent, pos);
				// בלי "מוסתר": Word מסתיר ערכים לבד, ומדלג על ערך שסומן כמוסתר כשהוא בונה את המפתח
				for (const type of [fldchartype_Begin, fldchartype_End]) {
					const c = new ParaFieldChar(type, doc);
					run.AddToContent(run.Content.length, c);
					c.SetRun(run);
					if (type === fldchartype_Begin) run.AddInstrText(code, run.Content.length);
				}
				parent.AddToContent(pos + 1, run);
			}
		});
	};

	/** מוחק את כל הסימונים של ערך */
	api['removeTerm'] = term =>
		act(() => {
			for (const p of everywhere()) {
				const gone = [];
				fields(p, f => {
					const t = api.termOf(f.code);
					if (t && t['term'] === term['term'] && t['sub'] === term['sub']) gone.push(...f.items);
				});
				for (const [run, i] of gone.reverse()) run.RemoveFromContent(i, 1, true);
			}
		});
})(window);
