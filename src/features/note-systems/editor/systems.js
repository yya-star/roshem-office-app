// SPDX-License-Identifier: AGPL-3.0-only
// מערכות הערות: כולן הערות שוליים רגילות, והסגנון של ההערה אומר לאיזו מערכת היא שייכת.
// לכל מערכת מספור משלה, ולכן המספר נספר בתוך המערכת ולא בכל החיבור
(function (window) {
	'use strict';

	const Reference = AscWord.CRunFootnoteReference.prototype;

	const systemOf = note => {
		const p = note.GetFirstParagraph();
		const id = p && p.Style_Get();
		return id || note.Get_LogicDocument().GetStyles().GetDefaultFootnoteText();
	};

	const several = doc => {
		// רשימת ההערות של העורך מתחלפת בכל שינוי בהערות, ולכן היא גם המפתח של הספירה
		const list = doc.GetFootnotesList(null, null);
		if (doc.roshemCount?.list === list && doc.roshemCount.turn === turn) return doc.roshemCount;
		const next = new Map(),
			numbers = new Map();
		for (const note of list) {
			if (note.IsCustomMarkFollows()) continue;
			const sys = systemOf(note),
				n = (next.get(sys) || 0) + 1;
			next.set(sys, n);
			numbers.set(note.GetId(), n);
		}
		return (doc.roshemCount = { list, turn, numbers, many: next.size > 1 });
	};
	let turn = 0;

	const updateNumber = Reference.UpdateNumber;
	Reference.UpdateNumber = function (PRS, isKeepNumber) {
		updateNumber.call(this, PRS, isKeepNumber);
		if (isKeepNumber || !this.Footnote || PRS.IsFastRecalculate() || !(PRS.TopDocument instanceof CDocument)) return;
		const count = several(this.Footnote.Get_LogicDocument());
		const number = count.many && count.numbers.get(this.Footnote.GetId());
		if (!number || number === this.Number) return;
		this.Number = number;
		this.private_Measure();
		this.Footnote.SetNumber(number, PRS.GetSectPr(), false);
	};

	// אחרי ביטול העורך ממשיך להחזיק ברשימה הערה שכבר אינה, והיא הייתה נספרת
	const undone = CDocument.prototype.UpdateAfterUndoRedo;
	CDocument.prototype.UpdateAfterUndoRedo = function () {
		this.ClearListsCache();
		turn++;
		return undone.apply(this, arguments);
	};

	// הערה חדשה נכתבת בכיוון של הפסקה שהיא מסומנת בה, גם כשסגנון ההערות של המסמך לא קובע כיוון
	const addFootnote = CDocument.prototype._addFootnote;
	CDocument.prototype._addFootnote = function () {
		const from = this.GetCurrentParagraph(),
			rtl = from && from.Get_CompiledPr2(false).ParaPr.Bidi;
		const note = addFootnote.apply(this, arguments);
		if (note && rtl) {
			const p = note.GetFirstParagraph();
			if (!p.Get_CompiledPr2(false).ParaPr.Bidi) p.SetParagraphBidi(true);
		}
		return note;
	};

	const color = hex => {
		const v = parseInt(hex.slice(1), 16);
		return { r: v >> 16, g: (v >> 8) & 255, b: v & 255 };
	};

	const api = (window['RoshemEditor'] = window['RoshemEditor'] || {});
	const logic = () => Asc.editor.WordControl.m_oLogicDocument;

	// בקבצים ישנים של רושם הסגנון נקרא "כתביא – …". השם נשאר כך בקובץ, ובתוכנה הוא כמו השם של היום
	const OWN = 'רושם – ',
		OLD = 'כתביא – ';
	api.styleName = (styles, id) => {
		const name = styles.Get_Name(id) || '';
		return name.startsWith(OLD) ? OWN + name.slice(OLD.length) : name;
	};
	/** @param {string} own השם בלי הקידומת @returns {string|null} הסגנון, בשם של היום או בשם הישן */
	api.styleOf = (styles, own) => styles.GetStyleIdByName(OWN + own) || styles.GetStyleIdByName(OLD + own) || null;

	/** כל הסגנונות של הערות במסמך, וגם מערכת שנוספה ועוד אין בה הערות */
	api['systems'] = () => {
		const doc = logic(),
			styles = doc.GetStyles(),
			used = new Map([[styles.GetDefaultFootnoteText(), 0]]);
		for (const id in styles.Style) if (api.styleName(styles, id).startsWith(OWN) && styles.Style[id].GetType() === styletype_Paragraph) used.set(id, 0);
		for (const note of doc.GetFootnotesList(null, null)) {
			const id = systemOf(note);
			used.set(id, (used.get(id) || 0) + 1);
		}
		return [...used].map(([id, count]) => {
			const pr = styles.Get_Pr(id, styletype_Paragraph).TextPr,
				c = pr.Color;
			return {
				'id': id,
				'name': api.styleName(styles, id),
				'main': id === styles.GetDefaultFootnoteText(),
				'color': c && !c.Auto ? '#' + [c.r, c.g, c.b].map(v => v.toString(16).padStart(2, '0')).join('') : null,
				'font': pr.RFonts.CS?.Name || pr.RFonts.Ascii?.Name || null,
				'size': pr.FontSizeCS || pr.FontSize || null,
				'count': count
			};
		});
	};

	/** מערכת חדשה היא סגנון חדש, מבוסס על סגנון הערת השוליים, בצבע ובגופן משלו. כאן בלי לפתוח פעולה, כדי שביטול אחד יחזיר גם כמה מערכות */
	api.newSystem = look => {
		const styles = logic().GetStyles(),
			name = OWN + look['name'],
			known = api.styleOf(styles, look['name']);
		if (known) return known;
		const style = new AscWord.CStyle(name, styles.GetDefaultFootnoteText(), null, styletype_Paragraph, false);
		style.SetQFormat(true);
		const pr = { Color: color(look['color']) };
		if (look['font']) {
			const f = { Name: look['font'], Index: -1 };
			pr.RFonts = { Ascii: f, HAnsi: f, CS: f, EastAsia: f };
		}
		if (look['size']) pr.FontSize = pr.FontSizeCS = look['size'];
		const text = new CTextPr();
		text.Set_FromObject(pr);
		style.Set_TextPr(text);
		return styles.Add(style);
	};
	api['addSystem'] = look => {
		const doc = logic();
		if (doc.IsSelectionLocked(AscCommon.changestype_Document_Styles)) return null;
		doc.StartAction(AscDFH.historydescription_Document_AddNewStyle);
		const id = api.newSystem(look);
		doc.UpdateInterface();
		doc.FinalizeAction();
		Asc.editor.GenerateStyles();
		return id;
	};

	/** שינוי השם, הצבע, הגופן והגודל. גם הסימונים שכבר בגוף מקבלים את הצבע החדש */
	api['editSystem'] = (id, look) => {
		const doc = logic(),
			styles = doc.GetStyles(),
			style = styles.Get(id);
		if (!style || doc.IsSelectionLocked(AscCommon.changestype_Document_Styles)) return false;
		const was = api.innerName(styles, id);
		doc.StartAction(AscDFH.historydescription_Document_AddNewStyle);
		if (id !== styles.GetDefaultFootnoteText() && look['name'] && api.styleName(styles, id) !== OWN + look['name']) style.Set_Name(OWN + look['name']);
		const text = style.TextPr.Copy();
		if (look['color']) {
			const c = color(look['color']);
			text.Color = new CDocumentColor(c.r, c.g, c.b, false);
		}
		if (look['font']) {
			const f = { Name: look['font'], Index: -1 };
			text.RFonts.Set_FromObject({ Ascii: f, HAnsi: f, CS: f, EastAsia: f });
		}
		if (look['size']) text.FontSize = text.FontSizeCS = look['size'];
		style.Set_TextPr(text);
		api.innerRenamed(id, was);
		if (id !== styles.GetDefaultFootnoteText())
			for (const note of doc.GetFootnotesList(null, null))
				if (systemOf(note) === id) note.GetRef()?.GetRun()?.Set_Color(text.Color ? text.Color.Copy() : undefined);
		doc.Recalculate();
		doc.UpdateInterface();
		doc.FinalizeAction();
		Asc.editor.GenerateStyles();
		return true;
	};

	/** הערה במערכת הזו במקום הסמן. הסימון בגוף מקבל את הצבע של המערכת */
	api.makeNote = id => {
		const doc = logic(),
			styles = doc.GetStyles(),
			note = doc._addFootnote();
		if (!note) return null;
		if (id !== styles.GetDefaultFootnoteText()) {
			note.GetFirstParagraph().Style_Add(id);
			const pr = styles.Get_Pr(id, styletype_Paragraph).TextPr,
				run = note.GetRef()?.GetRun();
			if (run && pr.Color) run.Set_Color(pr.Color.Copy());
		}
		turn++;
		return note;
	};
	api['addNote'] = id => {
		const doc = logic();
		if (doc.GetDocPosType() !== docpostype_Content || doc.IsSelectionLocked(AscCommon.changestype_Paragraph_Content)) return false;
		doc.StartAction(AscDFH.historydescription_Document_AddFootnote);
		const note = api.makeNote(id);
		if (note) {
			doc.Recalculate();
			doc.UpdateInterface();
		}
		doc.FinalizeAction();
		Asc.editor.asc_enableKeyEvents(true);
		return !!note;
	};

	/** העברת ההערה שבסמן למערכת אחרת */
	api['moveNote'] = id => {
		const doc = logic();
		if (doc.GetDocPosType() !== docpostype_Footnotes || doc.IsSelectionLocked(AscCommon.changestype_Paragraph_Content)) return false;
		const note = doc.GetFootnotesController().CurFootnote;
		if (!note) return false;
		const styles = doc.GetStyles(),
			pr = styles.Get_Pr(id, styletype_Paragraph).TextPr;
		doc.StartAction(AscDFH.historydescription_Document_SetParagraphStyle);
		for (const p of note.GetAllParagraphs()) p.Style_Add(id);
		note.GetRef()?.GetRun()?.Set_Color(pr.Color ? pr.Color.Copy() : undefined);
		turn++;
		doc.Recalculate();
		doc.UpdateInterface();
		doc.FinalizeAction();
		return true;
	};
	api.systemOf = systemOf;
	/** הערות עברו מערכת, והמספרים נספרים מחדש */
	api.recount = () => {
		turn++;
	};
})(window);
