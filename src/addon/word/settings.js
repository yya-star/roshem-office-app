// SPDX-License-Identifier: AGPL-3.0-only
// הגדרות העימוד נשמרות בתוך המסמך, בחלק XML משלהן. Word שומר חלק כזה כמו שהוא, גם כשעורכים בו את המסמך
(function (window) {
	'use strict';

	const SPACE = 'urn:roshem:layout',
		DESIGN = 0x52f1, // הסוג של השינוי, והשם של הצעד בביטול
		TOGETHER = 300; // פעולה אחת בטופס יכולה לשמור כמה פעמים
	const api = window['RoshemEditor'];
	const logic = () => Asc.editor.WordControl.m_oLogicDocument;
	const parts = () => logic().getCustomXmlManager();
	let undone = null;

	/** @returns {string} מה שנשמר במסמך, או ריק */
	api['settings'] = () => {
		const xml = parts().getXmlByNamespace(SPACE)[0];
		if (!xml) return '';
		const node = new DOMParser().parseFromString(xml.getText(), 'text/xml').documentElement;
		return node.namespaceURI === SPACE ? node.textContent : '';
	};

	const write = text => {
		const node = document.implementation.createDocument(SPACE, 'layout');
		node.documentElement.textContent = text;
		AscCommon.History.TurnOff();
		try {
			while (parts().deleteExactXml(null, SPACE));
			if (text) parts().createCustomXml(new XMLSerializer().serializeToString(node));
		} finally {
			AscCommon.History.TurnOn();
		}
	};

	// הביטול מחזיק את הטקסט ולא את החלק עצמו: בשמירה החלק מוחלף גם בלי צעד משלו, וביטול של חלק שכבר הוחלף היה משאיר שניים
	const place = { Get_Id: () => 'roshem-layout', Refresh_RecalcData: () => {} };
	function Design(was, now) {
		AscDFH.CChangesBase.call(this, place);
		this.was = was;
		this.now = now;
	}
	AscDFH.InheritBaseChange(Design, AscDFH.CChangesBase, DESIGN);
	Design.prototype.IsNeedRecalculate = () => false;
	Design.prototype.WriteToBinary = () => {};
	const turn = text => {
		write(text);
		undone?.(text);
	};
	Design.prototype.Undo = function () {
		turn(this.was);
	};
	Design.prototype.Redo = function () {
		turn(this.now);
	};

	/**
	 * quiet: ההגדרות שהמסמך נפתח איתן. הן נכנסות לקובץ בשמירה הבאה, אבל המסמך לא נחשב לשונה ואין מה לבטל
	 * joined: המשך של שינוי שם של מערכת, ומתבטל יחד איתו
	 */
	api['setSettings'] = (text, quiet, joined) => {
		const was = api['settings']();
		if (was === text) return;
		write(text);
		if (quiet) return;
		const { History } = AscCommon,
			// אחרי שמירה מתחיל צעד חדש, אחרת המסמך היה נחשב לשמור
			last = Asc.editor.isDocumentModified() && History.Index === History.Points.length - 1 ? History.Points[History.Index] : null,
			age = last ? Date.now() - last.Time : Infinity,
			own = last?.Description === DESIGN && age < TOGETHER ? last.Items.findLast(x => x.Data instanceof Design) : null;
		if (own) {
			own.Data.now = text;
			return api.edited();
		}
		if (joined && last?.Description === AscDFH.historydescription_Document_AddNewStyle && last.Items.length && age < 3000) return History.Add(new Design(was, text));
		const doc = logic();
		doc.StartAction(DESIGN);
		History.Add(new Design(was, text));
		doc.FinalizeAction();
		doc.UpdateInterface();
	};

	/** @param {(text: string) => void} fn ביטול או ביצוע חוזר החליפו את ההגדרות */
	api['settingsUndone'] = fn => (undone = fn);
})(window);
