// SPDX-License-Identifier: AGPL-3.0-only
// שינוי גודל של תמונה ושל עמודות בטבלה, כשהמקום בא מהעמוד המעומד
(function (window) {
	'use strict';

	const api = window['RoshemEditor'];
	const logic = () => Asc.editor.WordControl.m_oLogicDocument;
	const LEAST = 5, // מ״מ
		MOST = 558; // הגבול של Word

	const change = (p, act) => {
		const doc = logic();
		if (!doc.CanEdit() || doc.IsSelectionLocked(AscCommon.changestype_None, { Type: AscCommon.changestype_2_Element_and_Type, Element: p, CheckType: AscCommon.changestype_Paragraph_Content })) return false;
		doc.StartAction(AscDFH.historydescription_Document_ApplyImagePrWithUrl);
		try {
			act();
		} finally {
			doc.Recalculate();
			doc.UpdateInterface();
			doc.FinalizeAction();
		}
		return true;
	};

	/** @param {{ id: string, unit: number }} at @param {number} by פי כמה. הגובה משתנה יחד עם הרוחב */
	api['resizeImage'] = (at, by) => {
		const to = api.resolve(at),
			// המקום הוא לפני התמונה. היא יכולה להיות בקטע הבא, ולכן מחפשים מהצד שאחריה
			after = to && api.locate(to.p, to.unit + 1, to.inNote),
			item = after?.run.Content[after.index - 1],
			drawing = item instanceof ParaDrawing ? item : null,
			xfrm = drawing?.GraphicObj?.spPr?.xfrm;
		if (!xfrm || !(by > 0)) return false;
		const k = Math.min(MOST / Math.max(xfrm.extX, xfrm.extY), Math.max(LEAST / Math.min(xfrm.extX, xfrm.extY), by));
		return change(to.p, () => {
			xfrm.setExtX(xfrm.extX * k);
			xfrm.setExtY(xfrm.extY * k);
			drawing.CheckWH();
		});
	};

	/** הקו שבסוף התא זז, ושתי העמודות שלידו מתחלקות אחרת. הרוחב של הטבלה לא משתנה
	 * @param {{ id: string, unit: number }} at מקום בתא @param {number} by החלק מרוחב הטבלה; חיובי – התא מתרחב */
	api['resizeColumns'] = (at, by) => {
		const to = api.resolve(at),
			cell = to?.p.Parent.IsTableCellContent(true),
			table = cell && cell.GetTable();
		if (!table) return false;
		const rows = table.private_GetRowsInfo(),
			total = table.TableGridCalc.reduce((a, b) => a + b, 0),
			end = c => c.GetRow().GetCellInfo(c.GetIndex()).StartGridCol + c.GetGridSpan(),
			line = end(cell),
			pairs = [];
		let least = by * total;
		for (let r = 0; r < rows.length; r++) {
			const row = table.GetRow(r),
				first = rows[r].length - row.GetCellsCount(); // שורה שמתחילה בהיסט
			for (let c = 0; c + 1 < row.GetCellsCount(); c++) {
				if (end(row.GetCell(c)) !== line) continue;
				const a = rows[r][first + c],
					b = rows[r][first + c + 1];
				pairs.push([a, b]);
				least = Math.max(LEAST - a.W, Math.min(b.W - LEAST, least));
			}
		}
		if (!pairs.length || Math.abs(least) < 0.1) return false;
		return change(to.p, () => {
			for (const [a, b] of pairs) {
				a.W += least;
				b.W -= least;
			}
			table.SetTableLayout(tbllayout_Fixed);
			table.private_CreateNewGrid(rows);
		});
	};
})(window);
