// SPDX-License-Identifier: AGPL-3.0-only
// הוספת מסמכים שלמים לחיבור: הטקסט, הסגנונות, ההערות והתמונות. מערכת הערות באותו שם מתמזגת, כי היא אותו סגנון
(function (window) {
	'use strict';

	const api = window['RoshemEditor'];

	/** אותה מערכת יכולה להגיע בשם הישן, "כתביא – …", ולהיות כאן בשם של היום, או להיפך. ההערות עוברות לסגנון שכבר היה */
	const merge = (doc, had) => {
		const styles = doc.GetStyles(),
			kept = new Map(),
			moved = new Map();
		for (const id of [...had, ...Object.keys(styles.Style).filter(id => !had.has(id))]) {
			const name = api.styleName(styles, id);
			if (!name.startsWith('רושם – ') || styles.Get(id).GetType() !== styletype_Paragraph) continue;
			if (!kept.has(name)) kept.set(name, id);
			else if (!had.has(id)) moved.set(id, kept.get(name));
		}
		if (!moved.size) return;
		for (const p of doc.GetAllParagraphs()) if (moved.has(p.Style_Get())) p.Style_Add(moved.get(p.Style_Get()));
		for (const id of moved.keys()) styles.Remove(id);
	};

	/**
	 * @param {any[]} files data – המסמך בתבנית של העורך; images – שם התמונה ← הכתובת שלה; title – כותרת לפניו, או ריק
	 * @param {{ page: boolean, end: boolean }} how page – כל אחד בעמוד חדש; end – בסוף החיבור, ולא במקום הסמן
	 * @returns {Promise<boolean>} פעולה אחת, ולכן ביטול אחד מוריד הכול
	 */
	api['joinFiles'] = async (files, how) => {
		const editor = Asc.editor,
			doc = editor.WordControl.m_oLogicDocument,
			manager = new AscCommonWord.CInsertDocumentManager(editor);
		if (!doc.CanEdit() || !files.length) return false;
		if (how['end']) {
			doc.RemoveSelection();
			if (doc.GetDocPosType() !== docpostype_Content) doc.SetDocPosType(docpostype_Content);
			doc.MoveCursorToEndPos(false);
		}
		if (manager.checkLocked()) return false;
		const heading = doc.GetStyles().Get_Default_Heading(0),
			plain = doc.GetStyles().Get_Default_Paragraph(),
			had = new Set(Object.keys(doc.GetStyles().Style));
		manager.startLongAction();
		manager.startAction();
		try {
			for (const file of files) {
				const here = doc.GetCurrentParagraph();
				if (!here.IsEmpty()) doc.AddNewParagraph(false, true);
				const first = doc.GetCurrentParagraph();
				first.Style_Add(file['title'] ? heading : plain);
				if (how['page'] && first.GetIndex() > 0) first.Set_PageBreakBefore(true);
				if (file['title']) {
					for (const c of file['title']) doc.AddToParagraph(AscCommon.IsSpace(c.codePointAt(0)) ? new AscWord.CRunSpace() : new AscWord.CRunText(c.codePointAt(0)), false);
					doc.AddNewParagraph(false, true);
					const next = doc.GetCurrentParagraph();
					next.Style_Add(plain);
					next.Set_PageBreakBefore(false);
				}
				editor.insertDocumentUrlsData = { imageMap: file['images'], documents: [], convertCallback: () => {}, endCallback: () => {} };
				await new Promise(done => manager.pasteData(new Uint8Array(file['data']), done));
			}
		} finally {
			// העורך שומר בצד את רשימות הפסקאות וההערות, והן נקראו תוך כדי ההוספה: בלי זה הן לא היו נספרות ולא ממוספרות
			doc.ClearListsCache();
			merge(doc, had);
			api.recount();
			manager.finalizeAction();
			editor.endInsertDocumentUrls();
			manager.endLongAction();
		}
		return true;
	};
})(window);
