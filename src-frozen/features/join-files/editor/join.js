// SPDX-License-Identifier: AGPL-3.0-only
// הוספת מסמכים שלמים לחיבור: הטקסט, הסגנונות, ההערות והתמונות. מערכת הערות באותו שם מתמזגת, כי היא אותו סגנון
(function (window) {
	'use strict';

	const api = window['RoshemEditor'];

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
			plain = doc.GetStyles().Get_Default_Paragraph();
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
			api.recount();
			manager.finalizeAction();
			editor.endInsertDocumentUrls();
			manager.endLongAction();
		}
		return true;
	};
})(window);
