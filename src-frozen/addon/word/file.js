// SPDX-License-Identifier: AGPL-3.0-only
// פתיחה ושמירה מול השרת המקומי של רושם, במקום שרת המסמכים
(function (window) {
	'use strict';

	const base = AscCommon.baseEditorsApi.prototype;
	const word = window['Asc']['asc_docs_api'] ? window['Asc']['asc_docs_api'].prototype : window['asc_docs_api'].prototype;

	base._openChartOrLocalDocument = function () {
		// הכתובת משמשת גם את התמונות של המסמך: <כתובת>media/<שם>
		this.documentUrl = '/api/doc/' + this.DocInfo.get_Id() + '/';
		// הבקשה יכולה לחכות במסך הפתיחה זמן רב, והדפדפן מבטל אותה כשהרשת מתחלפת או כשהמחשב מתעורר. אז שואלים שוב
		const load = () =>
			fetch(this.documentUrl + 'Editor.bin').then(
				r => {
					if (!r.ok) throw new Error('HTTP ' + r.status);
					return r.arrayBuffer();
				},
				() => new Promise(done => setTimeout(done, 500)).then(load)
			);
		load()
			.then(data => this.asc_openDocumentFromBytes(new Uint8Array(data)))
			.catch(() => this.sendEvent('asc_onError', Asc.c_oAscError.ID.ConvertationOpenError, Asc.c_oAscError.Level.Critical));
	};

	// מסמך בלי שפה מוגדרת הוא כאן עברי; ברירת המחדל של העורך היא ערבית
	const languages = CLang.prototype.InitDefault;
	CLang.prototype.InitDefault = function () {
		languages.call(this);
		this.Bidi = 1037;
	};

	// תמונות שמודבקות יחד עם טקסט. העורך שולח אותן לשרת המסמכים בערוץ של העבודה המשותפת, שאין כאן.
	// תמונה מכתובת באינטרנט לא מורידים
	AscCommon.CDocsCoApi.prototype.openDocument = function (request) {
		const editor = Asc.editor;
		if (request['c'] !== 'imgurls') return;
		const upload = async src => {
			try {
				// גם תמונה של מסמך אחר שפתוח באותה תוכנה, כשמוסיפים אותו לחיבור
				if (!/^(data:image|blob:)/.test(src) && !src.startsWith(location.origin + '/api/doc/')) throw new Error('not local');
				const r = await fetch('/upload/' + request['id'], { method: 'POST', body: await (await fetch(src)).blob() });
				if (!r.ok) throw new Error('HTTP ' + r.status);
				const [path, url] = Object.entries(await r.json())[0];
				return { 'path': path, 'url': url };
			} catch {
				return { 'path': 'error', 'url': 'error' };
			}
		};
		const queue = async () => {
			const urls = [];
			for (const src of request['data']) urls.push(await upload(src)); // בזו אחר זו, כדי שהסדר יישמר
			editor.fCurCallback?.({ 'type': 'imgurls', 'status': 'ok', 'data': { 'urls': urls, 'error': 0 } });
		};
		queue();
	};

	// הדפסה וייצוא: שרת מסמכים מודיע בערוץ של העבודה המשותפת שהקובץ מוכן. כאן התשובה לבקשה היא ההודעה
	const send = AscCommon.saveWithParts;
	AscCommon.saveWithParts = (command, ready, asked, ...rest) => send(command, ready, asked || ready, ...rest);

	const host = () => window.parent !== window && window.parent['RoshemHost'];

	word['roshem_getFile'] = function () {
		return this['asc_nativeGetFile']();
	};
	word['roshem_isModified'] = function () {
		return this.isDocumentModified();
	};
	word['roshem_saved'] = function () {
		AscCommon.History.Reset_SavedIndex(true);
		this.CheckChangedDocument();
	};

	// השמירה האוטומטית של העורך מיועדת לעבודה משותפת; כאן שומרים רק בפקודה
	word.asc_Save = function (isAutoSave) {
		if (isAutoSave || !host()) return false;
		host()['save']();
		return true;
	};
	word['asc_Save'] = word.asc_Save;
})(window);
