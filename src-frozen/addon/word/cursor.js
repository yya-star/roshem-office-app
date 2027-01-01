// SPDX-License-Identifier: AGPL-3.0-only
// המקום המדויק של הסמן ושל הסימון, בשפה שחלונית העימוד מבינה: מזהה של פסקה או הערה, ומספר התווים מתחילתה.
// תמונה, מעבר שורה וציון של הערה הם תו אחד. כך לחיצה באמצע מילה בעמוד מעמידה את הסמן בדיוק שם
(function (window) {
	'use strict';

	const api = window['RoshemEditor'];
	const logic = () => Asc.editor.WordControl.m_oLogicDocument;
	const { eachItem, unitsOf } = api;

	const length = (p, inNote) => {
		let sum = 0;
		eachItem(p, item => {
			sum += unitsOf(item, inNote);
		});
		return sum;
	};

	/** כמה תווים יש בפסקה לפני מקום בקטע שלה */
	const unitAt = (p, run, index, inNote) => {
		let sum = 0,
			passed = false;
		eachItem(
			p,
			(item, r, i) => {
				if (r === run && i >= index) return true;
				sum += unitsOf(item, inNote);
			},
			r => {
				if (passed) return true;
				passed = r === run;
			}
		);
		return sum;
	};

	/** המקום אחרי מספר תווים. אחרי התו ולא לפני הבא, כדי שהקלדה תמשיך את העיצוב של מה שלפניה */
	const locate = (p, unit, inNote) => {
		let sum = 0,
			found = null,
			last = null;
		eachItem(p, (item, run, i) => {
			if (item.Type === para_End) return (last = { p, run, index: i });
			const n = unitsOf(item, inNote);
			if (!n) return;
			if (sum === unit) return (found = { p, run, index: i });
			sum += n;
			if (sum >= unit) return (found = { p, run, index: i + 1 });
		});
		if (found || last) return found || last;
		p.CheckRunContent(run => {
			last = { p, run, index: run.Content.length };
			return false;
		});
		return last;
	};

	/** הפסקה שהמקום הזה בתוכה, ומספר התווים מתחילתה. הערה יכולה להיות כמה פסקאות */
	const resolve = ({ 'id': id, 'unit': unit }) => {
		const item = AscCommon.g_oTableId.Get_ById(id);
		if (item instanceof Paragraph) return { p: item, unit, inNote: false };
		if (!(item instanceof CFootEndnote)) return null;
		const list = item.GetAllParagraphs();
		let left = unit + (api.skips.get(id) || 0);
		for (const p of list) {
			const n = length(p, true);
			if (left <= n || p === list[list.length - 1]) return { p, unit: Math.min(left, n), inNote: true };
			left -= n + 1;
		}
		return null;
	};
	const placeOf = at => {
		const to = resolve(at);
		return to && locate(to.p, to.unit, to.inNote);
	};

	/** תוכן ומקום בתוכו ← המזהה ומספר התווים, או null כשהסמן במקום שהעימוד לא מכיר (תיבת טקסט, כותרת עליונה) */
	const describe = (content, selection, start) => {
		const path = content?.GetContentPosition(selection, start) || [];
		let p = null,
			run = null,
			index = 0;
		for (const x of path) {
			if (x.Class instanceof Paragraph) p = x.Class;
			else if (x.Class instanceof ParaRun) {
				run = x.Class;
				index = x.Position;
			}
		}
		if (!p) return null;
		if (!(content instanceof CFootEndnote)) return { 'id': p.GetId(), 'unit': run ? unitAt(p, run, index, false) : 0 };
		let unit = run ? unitAt(p, run, index, true) : 0;
		for (const q of content.GetAllParagraphs()) {
			if (q === p) break;
			unit += length(q, true) + 1;
		}
		return { 'id': content.GetId(), 'unit': Math.max(0, unit - (api.skips.get(content.GetId()) || 0)) };
	};

	/** @returns {any} anchor ו־head; זהים כשאין סימון */
	api['cursor'] = () => {
		const doc = logic(),
			type = doc.GetDocPosType(),
			used = doc.IsSelectionUse() && !doc.IsSelectionEmpty();
		let anchor = doc,
			head = doc;
		if (type === docpostype_Footnotes || type === docpostype_Endnotes) {
			const foot = type === docpostype_Footnotes,
				area = foot ? doc.GetFootnotesController() : doc.GetEndnotesController(),
				key = foot ? 'Footnote' : 'Endnote';
			anchor = used ? area.Selection.Start[key] : area['Cur' + key] || area.CurFootnote || area.CurEndnote;
			head = used ? area.Selection.End[key] : anchor;
		} else if (type !== docpostype_Content) return null;
		const b = describe(head, used, false),
			a = used ? describe(anchor, true, true) : b;
		return a && b ? { 'anchor': a, 'head': b } : null;
	};

	const pathOf = x => {
		const path = x.run.GetDocumentPositionFromObject();
		path.push({ Class: x.run, Position: x.index });
		const note = path.findIndex(y => y.Class instanceof CFootEndnote);
		return note > 0 ? path.slice(note) : path;
	};

	/** מסמן בין שני מקומות באותו תוכן, בלי לעדכן את המסך */
	const select = (a, b) => {
		const from = pathOf(a),
			to = pathOf(b);
		if (from[0].Class !== to[0].Class || (a.run === b.run && a.index === b.index)) return false;
		logic().RemoveSelection();
		a.run.SetThisElementCurrent();
		from[0].Class.SetSelectionByContentPositions(from, to);
		return true;
	};
	/** מעמיד את הסמן, בלי לעדכן את המסך */
	const stand = at => {
		const pos = at.p.Get_PosByElement(at.run);
		if (!pos) return false;
		pos.Add(at.index);
		logic().RemoveSelection();
		at.p.Set_ParaContentPos(pos, false, -1, -1);
		at.p.Document_SetThisElementCurrent(false);
		return true;
	};

	/** מעמיד את הסמן, או מסמן מ־anchor עד head */
	api['place'] = (anchor, head) => {
		const doc = logic(),
			a = placeOf(anchor),
			b = head && placeOf(head);
		if (!a) return false;
		doc.ResetTextSelectionType?.();
		if (!(b && select(a, b)) && !stand(b || a)) return false;
		doc.RecalculateCurPos();
		doc.UpdateSelection();
		doc.UpdateInterface();
		return true;
	};
	// הגובה של הסמן בחלון, גם כשהוא מחוץ למה שרואים, וגלילה שמביאה אותו לגובה אחר. בשביל מעבר בין תצוגות
	const top = () => {
		const d = Asc.editor.WordControl.m_oDrawingDocument,
			area = document.getElementById('id_viewer')?.getBoundingClientRect() || { top: 0 },
			at = d.ConvertCoordsToCursorWR(d.m_dTargetX, d.m_dTargetY, d.m_lTargetPage);
		return at && !at.Error ? area.top + at.Y : null;
	};
	api['caretTop'] = () => {
		const own = document.getElementById('id_target_cursor')?.getBoundingClientRect();
		return own && own.height ? own.top : top();
	};
	api['scrollBy'] = dy => {
		const scroll = Asc.editor.WordControl.m_oScrollVerApi;
		if (scroll && Math.abs(dy) > 2) scroll.scrollToY(Math.max(0, scroll.getCurScrolledY() + dy));
	};
	Object.assign(api, { resolve, locate, placeOf, select, stand });

	/** תפריט הלחיצה הימנית של העורך, במקום הזה בחלון */
	api['menu'] = (x, y) => Asc.editor.sync_ContextMenuCallback({ Type: Asc.c_oAscContextMenuTypes.Common, X_abs: x, Y_abs: y });
})(window);
