// SPDX-License-Identifier: AGPL-3.0-only
// גופני ערכת הנושא: ארבעת הגופנים שבראש הרשימה של Word, והגופן לעברית כשהערכה לא קובעת אותו במפורש
(function (window) {
	'use strict';

	const api = window['RoshemEditor'];
	const logic = () => Asc.editor.WordControl.m_oLogicDocument;

	// בערכות של Word השדה הכללי לכתב מימין לשמאל ריק, והגופן לעברית רשום בנפרד. העורך לא קורא אותו, והיה מציג את הגופן הלועזי
	const HEBREW = { 'majorBidi': 'Times New Roman', '+mj-cs': 'Times New Roman', 'minorBidi': 'Arial', '+mn-cs': 'Arial' };
	const scheme = AscFormat.FontScheme.prototype,
		usual = scheme.checkFont;
	scheme.checkFont = function (font) {
		return HEBREW[font] && !this.fontMap[font] ? HEBREW[font] : usual.call(this, font);
	};

	const FONTS = [
		['majorHAnsi', 'כותרות'],
		['minorHAnsi', 'גוף'],
		['majorBidi', 'כותרות'],
		['minorBidi', 'גוף']
	];

	/** לפי הסדר של Word: שני הלועזיים, ואחריהם שני העבריים */
	api['themeFonts'] = () => {
		const fonts = logic().GetTheme()?.themeElements?.fontScheme;
		return fonts ? FONTS.map(([key, title]) => ({ 'key': key, 'title': title, 'name': fonts.checkFont(key) })) : [];
	};

	/** הטקסט המסומן מקבל גופן של ערכת הנושא, ומשתנה יחד איתה. בלי key – חוזר לגופן של הסגנון שלו */
	api['themeFont'] = key => {
		const doc = logic();
		const act = () => {
			if (doc.IsSelectionLocked(AscCommon.changestype_Paragraph_TextProperties)) return;
			doc.StartAction(AscDFH.historydescription_Document_SetTextFontName);
			try {
				const pr = new AscWord.ParaTextPr(),
					fonts = pr.Value.RFonts;
				// null מוחק את מה שנקבע לטקסט, ו־undefined משאיר אותו
				fonts.AsciiTheme = fonts.HAnsiTheme = fonts.CSTheme = fonts.EastAsiaTheme = key || null;
				if (!key) fonts.Ascii = fonts.HAnsi = fonts.CS = fonts.EastAsia = null;
				doc.AddToParagraph(pr);
				doc.Recalculate();
				doc.UpdateInterface();
			} finally {
				doc.FinalizeAction();
			}
		};
		if (!doc.CanEdit()) return;
		const name = key && doc.GetTheme().themeElements.fontScheme.checkFont(key),
			ended = () => {
				Asc.editor.sync_EndAction(Asc.c_oAscAsyncActionType.Information, Asc.c_oAscAsyncAction.LoadFont);
				act();
			};
		if (!name || !AscCommon.g_font_loader.LoadFont(AscFonts.g_fontApplication.GetFontInfo(name), ended)) act();
	};
})(window);
