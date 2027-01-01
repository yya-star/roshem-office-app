// SPDX-License-Identifier: AGPL-3.0-only
// כתיבה צמוד לציון של הערה. הציון צבוע בצבע של המערכת שלו, והעורך מעתיק את העיצוב שלו למה שנכתב לידו;
// כאן הכתוב מקבל את העיצוב של הטקסט שסביב הציון
(function (window) {
	'use strict';

	const api = window['RoshemEditor'];
	const Run = ParaRun.prototype;

	const isMark = item => !!item && [para_FootnoteReference, para_EndnoteReference, para_FootnoteRef, para_EndnoteRef].includes(item.Type);
	const beside = (run, pos) => isMark(run.Content[pos - 1]) || isMark(run.Content[pos]);
	const isText = x => x instanceof ParaRun && !x.IsMathRun() && x.Content.some(i => i.Type === para_Text || i.Type === para_Space) && !x.Content.some(isMark);

	/** העיצוב של הטקסט שליד הציון: מה שלפניו, ואם הציון בתחילת הפסקה – מה שאחריו */
	const plainPr = run => {
		const all = run.GetParent()?.Content || [],
			at = all.indexOf(run),
			near = all.slice(0, Math.max(at, 0)).reverse().find(isText) || all.slice(at + 1).find(isText);
		if (near) return near.Pr.Copy();
		const pr = run.Pr.Copy();
		pr.RStyle = pr.VertAlign = pr.Color = pr.Unifill = undefined;
		return pr;
	};

	const split = Run.private_SplitRunInCurPos;
	Run.private_SplitRunInCurPos = function () {
		const pr = beside(this, this.State.ContentPos) ? plainPr(this) : null,
			fresh = split.apply(this, arguments);
		if (fresh && pr) fresh.SetPr(pr);
		return fresh;
	};

	// בחירה של מודגש, גופן וכדומה לפני שכותבים פותחת מקום ריק עם העיצוב של הציון
	const apply = Run.Apply_TextPr;
	Run.Apply_TextPr = function (TextPr, IncFontSize, ApplyToAll) {
		const pr = !ApplyToAll && !this.State.Selection.Use && beside(this, this.State.ContentPos) ? plainPr(this) : null,
			parts = apply.apply(this, arguments),
			fresh = parts?.[1];
		if (!pr || !fresh || fresh.Content.length) return parts;
		fresh.SetPr(pr);
		if (IncFontSize === undefined) fresh.Apply_Pr(TextPr);
		else fresh.IncreaseDecreaseFontSize(IncFontSize);
		return parts;
	};

	// הדבקה של טקסט פשוט שואלת מה העיצוב במקום הסמן
	const direct = Run.GetDirectTextPr;
	Run.GetDirectTextPr = function () {
		return !this.State.Selection.Use && beside(this, this.State.ContentPos) ? plainPr(this) : direct.apply(this, arguments);
	};

	// מעבר פסקה אחרי ציון: הפסקה החדשה מתחילה בעיצוב של הטקסט
	const divide = Paragraph.prototype.Split;
	Paragraph.prototype.Split = function () {
		const run = this.Content[this.CurPos.ContentPos],
			pr = run instanceof ParaRun && beside(run, run.State.ContentPos) ? plainPr(run) : null,
			fresh = divide.apply(this, arguments);
		if (pr && fresh)
			for (const r of fresh.Content) {
				if (!(r instanceof ParaRun) || r.Content.some(i => i.Type !== para_End)) break;
				r.SetPr(pr.Copy());
			}
		return fresh;
	};

	/** מקום לכתוב בו: ליד ציון נפתח קטע משלו @returns {{ run: any, index: number }} */
	api.writable = ({ run, index }) => {
		if (!beside(run, index)) return { run, index };
		run.State.ContentPos = index;
		return { run: run.private_SplitRunInCurPos(), index: 0 };
	};
})(window);
