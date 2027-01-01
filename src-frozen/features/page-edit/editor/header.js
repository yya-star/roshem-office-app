// SPDX-License-Identifier: AGPL-3.0-only
(function (window) {
	'use strict';

	/** הסמן בתוך כותרת עליונה או תחתונה */
	window['RoshemEditor']['inHeader'] = () => Asc.editor.WordControl.m_oLogicDocument.GetDocPosType() === docpostype_HdrFtr;
})(window);
