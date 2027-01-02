// SPDX-License-Identifier: AGPL-3.0-only
// הוספת תמונה מוכנה למסמך, בשורה משלה ובאמצע
(function (window) {
	'use strict';

	const api = window['RoshemEditor'];
	const logic = () => Asc.editor.WordControl.m_oLogicDocument;

	/** רוחב הטור שהסמן בו, במ״מ */
	api['columnWidth'] = () => logic().GetColumnSize().W;

	/**
	 * בגוף התמונה עומדת בשורה חדשה אחרי הפסקה של הסמן, או בפסקה עצמה כשהיא ריקה. בהערה ובתא של טבלה – במקום הסמן
	 * @param {string} src התמונה, כ־data: @param {number} w במ״מ @param {number} h @returns {Promise<boolean>} האם נוספה
	 */
	api['addPicture'] = async (src, w, h) => {
		const editor = Asc.editor;
		const [file] = await new Promise(done => AscCommon.sendImgUrls(editor, [src], done));
		if (!file || file.url === 'error') return false;
		await new Promise(done => editor.ImageLoader.LoadImagesWithCallback([file.url], done));
		const doc = logic();
		if (!doc.CanEdit() || doc.IsSelectionLocked(AscCommon.changestype_Document_Content)) return false;
		doc.StartAction(AscDFH.historydescription_Document_AddImageUrl);
		try {
			doc.RemoveSelection();
			const here = doc.GetCurrentParagraph();
			if (here && here.GetParent() === doc) {
				let p = here;
				if (!here.IsEmpty()) {
					here.MoveCursorToEndPos();
					doc.AddNewParagraph(false, true);
					p = doc.GetCurrentParagraph();
					p.Style_Add(doc.GetStyles().Get_Default_Paragraph());
				}
				p.RemoveNumPr();
				p.SetParagraphIndent({ Left: 0, Right: 0, FirstLine: 0 });
				// רווח קבוע בין השורות היה חותך את התמונה
				p.SetParagraphSpacing({ Line: 1, LineRule: Asc.linerule_Auto });
				p.SetParagraphPageBreakBefore(false);
				p.SetParagraphAlign(AscCommon.align_Center);
			}
			doc.AddInlineImage(w, h, AscCommon.g_oDocumentUrls.getImageLocal(file.url) || file.url);
		} finally {
			doc.Recalculate();
			doc.UpdateInterface();
			doc.FinalizeAction();
		}
		return true;
	};
})(window);
