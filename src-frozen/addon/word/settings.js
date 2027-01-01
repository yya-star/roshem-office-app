// SPDX-License-Identifier: AGPL-3.0-only
// הגדרות העימוד נשמרות בתוך המסמך, בחלק XML משלהן. Word שומר חלק כזה כמו שהוא, גם כשעורכים בו את המסמך
(function (window) {
	'use strict';

	const SPACE = 'urn:roshem:layout';
	const api = window['RoshemEditor'];
	const word = window['Asc']['asc_docs_api'] ? window['Asc']['asc_docs_api'].prototype : window['asc_docs_api'].prototype;
	const parts = () => Asc.editor.WordControl.m_oLogicDocument.getCustomXmlManager();

	let dirty = false;

	/** @returns {string} מה שנשמר במסמך, או ריק */
	api['settings'] = () => {
		const xml = parts().getXmlByNamespace(SPACE)[0];
		if (!xml) return '';
		const node = new DOMParser().parseFromString(xml.getText(), 'text/xml').documentElement;
		return node.namespaceURI === SPACE ? node.textContent : '';
	};

	/** quiet: ההגדרות שהמסמך נפתח איתן. הן נכנסות לקובץ בשמירה הבאה, אבל המסמך לא נחשב לשונה */
	api['setSettings'] = (text, quiet) => {
		if (api['settings']() === text) return;
		const node = document.implementation.createDocument(SPACE, 'layout');
		node.documentElement.textContent = text;
		// לא פעולה של כתיבה, ולכן לא נרשם לביטול: Ctrl+Z שלא משנה דבר בטקסט רק מבלבל
		AscCommon.History.TurnOff();
		try {
			while (parts().deleteExactXml(null, SPACE));
			parts().createCustomXml(new XMLSerializer().serializeToString(node));
		} finally {
			AscCommon.History.TurnOn();
		}
		if (quiet) return;
		dirty = true;
		api.edited();
		Asc.editor.sendEvent('asc_onDocumentModifiedChanged');
	};

	const isModified = word.isDocumentModified;
	word.isDocumentModified = word['isDocumentModified'] = word['asc_isDocumentModified'] = function () {
		return isModified.call(this) || dirty;
	};
	const saved = word['roshem_saved'];
	word['roshem_saved'] = function () {
		const was = dirty;
		dirty = false;
		saved.call(this);
		if (was) this.sendEvent('asc_onDocumentModifiedChanged');
	};
})(window);
