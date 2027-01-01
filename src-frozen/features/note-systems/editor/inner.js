// SPDX-License-Identifier: AGPL-3.0-only
// הערה בתוך הערה, והזזה של ציון.
// ב־Word אין הערה בתוך הערת שוליים. כאן היא קטע בתוך ההערה, שסגנון התו שלו אומר לאיזו מערכת הוא שייך; רק בעימוד הוא
// יוצא משם ומקבל ציון ומקום משלו. ב־Word ובדפי הכתיבה הטקסט נשאר במקומו, בצבע של המערכת
(function (window) {
	'use strict';

	const api = window['RoshemEditor'];
	const logic = () => Asc.editor.WordControl.m_oLogicDocument;
	const PREFIX = 'רושם בתוך הערה – ',
		MAIN = 'הערות שוליים';

	const ownName = (styles, id) => (id === styles.GetDefaultFootnoteText() ? MAIN : (styles.Get_Name(id) || '').replace(/^רושם – /, ''));

	/** @returns {string|null} המערכת שהקטע שייך לה, או null כשהוא חלק רגיל מההערה */
	api.innerOf = run => {
		const id = run.Get_RStyle(),
			styles = logic().GetStyles(),
			name = id && styles.Get_Name(id);
		if (!name || !name.startsWith(PREFIX)) return null;
		const own = name.slice(PREFIX.length);
		return own === MAIN ? styles.GetDefaultFootnoteText() : styles.GetStyleIdByName('רושם – ' + own) || null;
	};

	/** סגנון התו של המערכת, ואם אין – חדש */
	const styleFor = system => {
		const styles = logic().GetStyles(),
			name = PREFIX + ownName(styles, system),
			known = styles.GetStyleIdByName(name);
		if (known) return known;
		const style = new AscWord.CStyle(name, null, null, styletype_Character, false),
			color = styles.Get_Pr(system, styletype_Paragraph).TextPr.Color,
			text = new CTextPr();
		text.Set_FromObject({ Color: color && !color.Auto ? { r: color.r, g: color.g, b: color.b } : { r: 90, g: 90, b: 90 }, Underline: false });
		style.Set_TextPr(text);
		return styles.Add(style);
	};
	/** המערכת קיבלה שם או צבע אחר, וגם הסגנון שבתוך ההערות משתנה איתה */
	api.innerRenamed = (system, was) => {
		const styles = logic().GetStyles(),
			style = styles.Get(styles.GetStyleIdByName(PREFIX + was)),
			color = styles.Get_Pr(system, styletype_Paragraph).TextPr.Color;
		if (!style) return;
		const now = PREFIX + ownName(styles, system);
		if (style.GetName() !== now) style.Set_Name(now);
		if (!color || color.Auto) return;
		const text = style.TextPr.Copy();
		text.Color = color.Copy();
		style.Set_TextPr(text);
	};
	api.innerName = ownName;

	/**
	 * הטקסט המסומן בהערה, או מה שיוקלד מכאן, הוא הערה בתוך ההערה; אם הוא כבר כזה – חוזר להיות חלק מההערה
	 * @returns {string} on, off, או ריק כשהסמן לא בתוך הערה
	 */
	api['inner'] = system => {
		const doc = logic(),
			type = doc.GetDocPosType();
		if ((type !== docpostype_Footnotes && type !== docpostype_Endnotes) || doc.IsSelectionLocked(AscCommon.changestype_Paragraph_Content)) return '';
		let on = false;
		doc.StartAction(AscDFH.historydescription_Document_AddNewStyle);
		try {
			const style = styleFor(system),
				now = doc.GetCalculatedTextPr().RStyle;
			on = now !== style;
			const pr = new AscWord.ParaTextPr({});
			pr.Value.RStyle = on ? style : null;
			doc.AddToParagraph(pr, false);
		} finally {
			doc.Recalculate();
			doc.FinalizeAction();
		}
		doc.UpdateInterface();
		return on ? 'on' : 'off';
	};

	// ---------- הזזת ציון ----------
	const WORD = /[\p{L}\p{M}\p{N}"'׳״]/u;

	/** ההערה שהסמן בה, או שהציון שלה צמוד לסמן */
	const near = () => {
		const doc = logic(),
			type = doc.GetDocPosType();
		if (type === docpostype_Footnotes) return doc.GetFootnotesController().CurFootnote;
		if (type === docpostype_Endnotes) return doc.GetEndnotesController().CurEndnote;
		const at = type === docpostype_Content && api['cursor']()?.['head'],
			to = at && api.resolve(at);
		if (!to || to.inNote) return null;
		const notes = [];
		api.readText(to.p, false, null, notes, 0);
		const found = notes.find(([unit]) => unit === to.unit - 1) || notes.find(([unit]) => unit === to.unit);
		return found ? AscCommon.g_oTableId.Get_ById(found[1]) : null;
	};
	api['markNear'] = () => !!near();

	/** @param {number} dir 1 – לסוף המילה הבאה, ‎-1 – לסוף המילה הקודמת @returns {string} moved, edge, או ריק כשאין ציון ליד הסמן */
	api['moveMark'] = dir => {
		const doc = logic(),
			note = near(),
			ref = note?.GetRef(),
			run = ref?.GetRun(),
			p = run?.GetParagraph();
		if (!p || ref.IsCustomMarkFollows() || !doc.CanEdit()) return '';
		const notes = [],
			whole = api.readText(p, false, null, notes, 0),
			from = notes.find(([, id]) => id === note.GetId())?.[0];
		if (from === undefined) return '';
		// המקום נמדד בטקסט שבלי הציון הזה
		const text = whole.slice(0, from) + whole.slice(from + 1),
			is = i => i >= 0 && i < text.length && WORD.test(text[i]),
			mark = i => text[i] === '\u0002';
		let to = from;
		if (dir > 0) {
			while (to < text.length && !is(to)) to++;
			if (to === text.length) return 'edge';
			while (is(to)) to++;
			while (mark(to)) to++;
		} else {
			while (mark(to - 1)) to--;
			while (is(to - 1)) to--;
			while (to > 0 && !is(to - 1)) to--;
			if (!to) return 'edge';
		}
		carry(ref, p, to);
		return 'moved';
	};

	/** הציון עובר למקום אחר, וההערה איתו. to – המקום בטקסט של הפסקה, כשהציון כבר לא נספר בו */
	const carry = (ref, p, to) => {
		const doc = logic(),
			run = ref.GetRun(),
			inBody = doc.GetDocPosType() === docpostype_Content,
			clears = doc.ClearNotesOnPreDelete;
		doc.StartAction(AscDFH.historydescription_Document_AddFootnote);
		try {
			const own = run.Pr.Copy();
			// ציון שנמחק מוחק את ההערה שלו, וכאן הוא רק עובר מקום
			doc.ClearNotesOnPreDelete = false;
			run.RemoveFromContent(run.Content.indexOf(ref), 1, true);
			const at = api.locate(p, to, false),
				parent = at.run.GetParent(),
				pos = at.run.GetPosInParent(parent),
				fresh = new ParaRun(p, false);
			at.run.Split2(at.index, parent, pos);
			fresh.SetPr(own);
			fresh.AddToContent(0, ref);
			parent.AddToContent(pos + 1, fresh);
		} finally {
			doc.ClearNotesOnPreDelete = clears;
			doc.Recalculate();
			doc.FinalizeAction();
		}
		if (inBody) api['place']({ 'id': p.GetId(), 'unit': to + 1 });
		doc.UpdateInterface();
	};

	/** גרירה של ציון בעכבר @param {string} id ההערה @param {{ id: string, unit: number }} at @returns {boolean} */
	api['moveMarkTo'] = (id, at) => {
		const doc = logic(),
			ref = AscCommon.g_oTableId.Get_ById(id)?.GetRef?.(),
			from = ref?.GetRun()?.GetParagraph(),
			to = api.resolve(at);
		// סימן שהוקלד ביד במקום המספר הוא טקסט רגיל, והיה נשאר מאחור
		if (!from || !to || to.inNote || ref.IsCustomMarkFollows() || !doc.CanEdit() || doc.IsSelectionLocked(AscCommon.changestype_Document_Content)) return false;
		const notes = [];
		let text = api.readText(to.p, false, null, notes, 0),
			unit = to.unit;
		if (to.p === from) {
			const was = notes.find(n => n[1] === id)[0];
			text = text.slice(0, was) + text.slice(was + 1);
			if (unit > was) unit--;
			if (unit === was) return false;
		}
		// ציון לא חותך מילה: הוא עומד אחריה
		const is = i => i >= 0 && i < text.length && WORD.test(text[i]);
		while (is(unit - 1) && is(unit)) unit++;
		carry(ref, to.p, unit);
		return true;
	};
})(window);
