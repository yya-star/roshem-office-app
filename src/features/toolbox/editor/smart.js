// SPDX-License-Identifier: AGPL-3.0-only
// גרש וגרשיים עבריים תוך כדי ההקלדה: ר"ת ← ר״ת. הסימן מוחלף רק כשמוקלד מה שאחריו, כי עד אז הוא יכול להיות גם מירכאות
(function (window) {
	'use strict';

	const api = window['RoshemEditor'];
	const LETTER = /[א-ת]/,
		AFTER_GERESH = /[א-ת\s.,:;)\]]/;
	let on = true;
	api['smart'] = v => {
		on = v;
	};

	/** @returns {any} השינוי בתו שלפני הסמן, לפי התו שמוקלד */
	const fix = c => {
		const doc = Asc.editor.WordControl.m_oLogicDocument,
			p = doc.GetCurrentParagraph();
		if (!p || doc.IsSelectionUse() || doc.IsTrackRevisions()) return null;
		const before = p.GetPrevRunElement(p.Get_ParaContentPos(false, false)),
			mark = before && before.Type === para_Text ? before.Value : 0;
		// גם אחרי שהעורך כבר הפך אותם למירכאות מעוגלות
		const double = mark === 0x22 || mark === 0x201c || mark === 0x201d;
		if (!double && mark !== 0x27 && mark !== 0x2018 && mark !== 0x2019) return null;
		if (!(double ? LETTER : AFTER_GERESH).test(c)) return null;
		const head = api['cursor']()?.['head'],
			at = head && api.resolve(head);
		if (!at) return null;
		const text = api.readText(at.p, at.inNote, null, [], 0).slice(0, at.unit - 1);
		if (!LETTER.test(text.replace(/[\u0591-\u05C7]+$/, '').slice(-1))) return null;
		return { 'id': head['id'], 'from': head['unit'] - 1, 'to': head['unit'], 'text': double ? '״' : '׳' };
	};

	const enter = CDocument.prototype.EnterText;
	CDocument.prototype.EnterText = function (value) {
		if (on && value) {
			const codes = typeof value === 'string' ? value.codePointsArray() : value,
				edit = codes.length === 1 && fix(String.fromCodePoint(codes[0]));
			if (edit) api['change']([edit]);
		}
		return enter.apply(this, arguments);
	};
})(window);
