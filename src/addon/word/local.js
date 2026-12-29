// SPDX-License-Identifier: AGPL-3.0-only
// נטען עם החלק הראשון של הליבה, לפני שהממשק שואל על ההרשאות
(function () {
	'use strict';

	const base = AscCommon.baseEditorsApi.prototype;

	// בלי שרת מסמכים אין מי שיודיע על ההרשאות: עורך מקומי פותח לעריכה
	base._onEndPermissions = function () {
		if (!this.isOnLoadLicense) return;
		const rights = new AscCommon.asc_CAscEditorPermissions();
		rights.setLicenseType(Asc.c_oLicenseResult.Success);
		rights.setRights(Asc.c_oRights.Edit);
		rights.setBuildVersion(AscCommon.g_cProductVersion);
		this.sendEvent('asc_onGetEditorPermissions', rights);
	};
})();
