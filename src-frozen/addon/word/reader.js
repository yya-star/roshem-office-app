// SPDX-License-Identifier: AGPL-3.0-only
// מה שחלונית העימוד צריכה מהמסמך, ישר מהזיכרון של העורך: בפתיחה – הכול, ואחר כך רק הפסקאות שהשתנו
(function (window) {
	'use strict';

	const HEBREW = /[\u0590-\u05FF\uFB1D-\uFB4F]/;
	const api = window['RoshemEditor'];
	const logic = () => Asc.editor.WordControl.m_oLogicDocument;

	let listener = null;
	let changed = new Set(), // פסקאות וטבלאות ברמה העליונה
		order = true, // נוספו או נמחקו פסקאות
		all = true,
		timer = 0,
		reads = new Map(), // מזהה → הטקסט של הקריאה האחרונה, כדי לא לשלוח מה שלא השתנה באמת
		skips = new Map(), // כמה רווחים הושמטו בתחילת כל הערה
		edits = 0; // כל שינוי במסמך, כולל ביטול וחזרה

	// לאיזו פסקה בגוף שייך מה שהשתנה. שינוי בתוך הערה הוא שינוי בפסקה שההערה מסומנת בה
	const topOf = item => {
		for (let i = 0; item && i < 20; i++) {
			const p = item instanceof Paragraph ? item : item.GetParagraph ? item.GetParagraph() : null;
			const content = p ? p.Parent : item instanceof CDocumentContentBase ? item : null;
			if (!content) return item instanceof CTable ? topOf(item.Parent) || item : null;
			if (content instanceof CDocument) return p;
			const top = content.GetTopDocumentContent?.() || content;
			if (top instanceof CFootEndnote) {
				item = top.GetRef()?.GetRun();
				continue;
			}
			if (!(top instanceof CDocument)) {
				item = anchorOf(top.Is_DrawingShape?.(true)); // תיבת טקסט שייכת לפסקה שהיא מעוגנת בה
				continue; // בכותרת עליונה, ובפסקה שעוד לא שובצה, אין כזאת
			}
			const outer = content.GetTopElement?.();
			return outer && outer.Parent instanceof CDocument ? outer : null;
		}
		return null;
	};

	const note = item => {
		// בזמן פתיחת המסמך העצמים עוד לא מחוברים, ובסופה נקרא הכול
		if (all || !item || !listener) return;
		// גם גודל הדף והשוליים, והכותרות שלו
		if (item instanceof CDocument || item instanceof AscWord.SectPr) order = true;
		else if (item instanceof ParaRun || item instanceof Paragraph || item instanceof CDocumentContentBase) {
			const top = topOf(item);
			// פסקה שעוד לא נכנסה למסמך: השינוי ברשימת הפסקאות יביא אותה
			if (top) changed.add(top.GetId());
			else order = true;
		} else if (item instanceof CStyles || item instanceof CStyle || item instanceof AscWord.CNum || item instanceof AscWord.CAbstractNum) all = true;
		else if (item instanceof CTable) {
			const top = topOf(item);
			if (top) changed.add(top.GetId());
			else order = true;
		} else if (item.GetParagraph) note(item.GetParagraph());
		else if (item.GetTable) note(item.GetTable());
		else if (item.group || item.parent instanceof ParaDrawing) return note(anchorOf(item));
		else return;
		wake();
	};
	// בהקלדה רצופה כל אות נשלחת בזמנה, ולא רק כשיש הפסקה
	const wake = () => {
		timer ||= setTimeout(send, 15);
	};

	const History = AscCommon.CHistory.prototype;
	const add = History.Add;
	const recorded = h => h.Index + ':' + (h.Points[h.Index]?.Items.length || 0);
	History.Add = function (change) {
		const was = recorded(this);
		add.apply(this, arguments);
		// העורך בונה גם מסמכים זמניים, למשל תצוגה מקדימה של סגנונות. הם לא נרשמים בהיסטוריה, ואינם עריכה
		if (this === AscCommon.History && recorded(this) !== was) edits++;
		if (Asc.editor && this === AscCommon.History && change?.GetClass) note(change.GetClass());
	};
	for (const name of ['Undo', 'Redo']) {
		const run = History[name];
		History[name] = function () {
			const changes = run.apply(this, arguments);
			edits++;
			for (const c of changes || []) note(c.GetClass?.());
			return changes;
		};
	}

	const hex = c => '#' + [c.r, c.g, c.b].map(v => v.toString(16).padStart(2, '0')).join('');

	/** העיצוב של קטע. גופן וגודל – במה שהם שונים מאלה של הפסקה, והשאר – במה שהוא שונה מהטקסט הרגיל (own.plain) */
	const look = (run, text, own) => {
		const pr = run.Get_CompiledPr(false),
			cs = HEBREW.test(text) || (!/\p{L}/u.test(text) && own.hebrew),
			of = (v, k) => (cs ? v[k + 'CS'] : v[k]),
			font = v => (cs ? v.RFonts.CS : v.RFonts.Ascii)?.Name;
		const out = {};
		if (of(pr, 'Bold') !== of(own.plain, 'Bold')) out['b'] = !!of(pr, 'Bold');
		if (of(pr, 'Italic') !== of(own.plain, 'Italic')) out['i'] = !!of(pr, 'Italic');
		if (pr.Underline && !own.plain.Underline) out['u'] = true;
		if (pr.Strikeout) out['s'] = true;
		if (pr.VertAlign === AscCommon.vertalign_SuperScript) out['v'] = 'sup';
		else if (pr.VertAlign === AscCommon.vertalign_SubScript) out['v'] = 'sub';
		if (of(pr, 'FontSize') !== of(own.pr, 'FontSize')) out['z'] = of(pr, 'FontSize');
		if (font(pr) !== font(own.pr)) out['f'] = font(pr);
		if (pr.Color && !pr.Color.Auto && !own.plain.Color?.IsEqual?.(pr.Color)) out['c'] = hex(pr.Color);
		if (pr.HighLight && pr.HighLight !== highlight_None) out['h'] = hex(pr.HighLight);
		return out;
	};

	/**
	 * תמונה: הכתובת שלה, והמידות. צורה, תרשים או תיבת טקסט: ציור שלהם, כמו שהעורך מצייר אותם
	 * @returns {any} w – הרוחב באחוזים מרוחב הטקסט, mm – הרוחב במילימטרים
	 */
	/** תמונה שהטקסט עוטף: הצד שהיא עומדת בו; center – הטקסט רק מעליה ומתחתיה, והיא באמצע; ריק – בתוך השורה, או מעל הטקסט */
	const floatOf = d => {
		if (d.Is_Inline()) return '';
		if (d.wrappingType === WRAPPING_TYPE_NONE) return '';
		const s = logic().SectPr,
			wide = s.GetContentFrameWidth(),
			from = d.X + d.Extent.W / 2 - s.PageMargins.Left - wide / 2, // המרחק מאמצע הטקסט
			side = from > 0 ? 'right' : 'left';
		if (d.wrappingType !== WRAPPING_TYPE_TOP_AND_BOTTOM) return side;
		return Math.abs(from) < wide / 12 ? 'center' : 'alone-' + side;
	};

	const readDrawing = d => {
		const shape = d.GraphicObj,
			wide = d.Extent.W,
			size = { 'float': floatOf(d), 'w': Math.round((1000 * wide) / logic().SectPr.GetContentFrameWidth()) / 10, 'mm': Math.round(wide * 10) / 10 };
		const fill = shape?.blipFill,
			crop = fill?.srcRect;
		if (fill?.RasterImageId && !shape.rot && shape.getObjectType() === AscDFH.historyitem_type_ImageShape)
			return { 'img': AscCommon.getFullImageSrc2(fill.RasterImageId), ...size, 'crop': crop ? [crop.t, 100 - crop.r, 100 - crop.b, crop.l] : null };
		let drawn = '';
		try {
			if (shape?.recalculate) shape.recalculate();
			drawn = shape?.getBase64Img(true, 'image/png') || '';
		} catch (e) {
			console.warn(e);
		}
		return /^data:image\/png;base64,./.test(drawn) ? { 'img': drawn, ...size, 'drawn': true } : { 'missing': true };
	};

	/** הפסקה שצורה מעוגנת בה, או null */
	const anchorOf = shape => {
		let top = shape;
		while (top?.group) top = top.group;
		return top?.parent instanceof ParaDrawing ? top.parent.GetParagraph() : null;
	};

	/**
	 * עובר על מה שמוצג בפסקה, לפי הסדר: בלי טקסט שנמחק במעקב שינויים, טקסט מוסתר וקוד של שדות
	 * @param {any} visit מחזירה ערך אמת כדי לעצור @param {any} [enter] נקראת בכל קטע, גם מוסתר @param {any} [leave]
	 */
	const eachItem = (p, visit, enter, leave) => {
		const codes = []; // שדות פתוחים; true – בתוך הקוד של השדה. מה שמוצג הוא רק התוצאה שלו
		p.CheckRunContent(run => {
			if (enter?.(run)) return true;
			if (run.GetReviewType() === reviewtype_Remove || run.Get_CompiledPr(false).Vanish) return false;
			for (let i = 0; i < run.Content.length; i++) {
				const item = run.Content[i];
				if (item.Type === para_FieldChar) {
					if (item.IsBegin()) codes.push(true);
					else if (item.IsSeparate()) codes[codes.length - 1] = false;
					else codes.pop();
				} else if (!codes.includes(true) && visit(item, run, i)) return true;
			}
			leave?.(run);
			return false;
		});
	};

	/** כמה תווים תופס פריט בספירה שמשותפת לעורך ולעימוד */
	const unitsOf = (item, inNote) => {
		switch (item.Type) {
			case para_Text:
				return item.Value > 0xffff ? 2 : 1;
			case para_Space:
			case para_Tab:
			case para_NewLine:
			case para_Drawing:
				return 1;
			case para_FootnoteReference:
			case para_EndnoteReference:
				return !inNote && item.GetFootnote() ? 1 : 0;
		}
		return 0;
	};

	const normal = () => {
		const styles = logic().GetStyles();
		return styles.Get_Pr(styles.Get_Default_Paragraph(), styletype_Paragraph);
	};

	/** plain – העיצוב שביחס אליו נמדדת הדגשה; בלעדיו, הסגנון של הפסקה עצמה: בכותרות ובהערות הוא נקבע בעימוד */
	const readRuns = (p, inNote, plain) => {
		const pr = p.Get_CompiledPr2(false).TextPr,
			out = [],
			own = { pr, plain: plain || pr, hebrew: true };
		let text = '',
			code = null; // הקוד של השדה שהסריקה בתוכו
		// ערך למפתח אינו טקסט, ויכול לעמוד גם בקטע מוסתר. לכן הקוד נאסף לפני שהקטע נקרא
		const fields = run => {
			if (run.GetReviewType() === reviewtype_Remove) return;
			for (const item of run.Content) {
				if (item.Type === para_InstrText) {
					if (code !== null) code += String.fromCodePoint(item.Value);
				} else if (item.Type === para_FieldChar) {
					const term = !item.IsBegin() && code !== null && api.termOf(code);
					if (term) out.push({ 'xe': term });
					code = item.IsBegin() ? '' : null;
				}
			}
		};
		const flush = run => {
			if (!text) return;
			const style = look(run, text, own),
				inner = inNote && api.innerOf(run);
			if (inner) {
				style['n'] = inner;
				delete style['c']; // הצבע הוא של המערכת, ורק בדפי הכתיבה
			}
			const last = out[out.length - 1];
			if (last && last['t'] !== undefined && JSON.stringify(last['l']) === JSON.stringify(style)) last['t'] += text;
			else out.push({ 't': text, 'l': style });
			text = '';
		};
		const visit = (item, run) => {
			switch (item.Type) {
				case para_Text:
					text += String.fromCodePoint(item.Value);
					break;
				case para_Space:
					text += item.Value === 0xa0 ? '\u00a0' : ' ';
					break;
				case para_Tab:
					text += '\t';
					break;
				case para_NewLine:
					flush(run);
					out.push(item.IsPageBreak?.() ? { 'page': true } : item.IsColumnBreak?.() ? { 'col': true } : { 'br': true });
					break;
				case para_FootnoteReference:
				case para_EndnoteReference:
					flush(run);
					if (!inNote && item.GetFootnote()) out.push(readNote(item.GetFootnote(), item.Type === para_EndnoteReference));
					break;
				case para_Drawing:
					flush(run);
					out.push(readDrawing(item));
					break;
			}
		};
		eachItem(p, visit, fields, flush);
		return out;
	};

	const readNote = (foot, end) => {
		const runs = [];
		foot.GetAllParagraphs().forEach((p, i) => {
			if (i) runs.push({ 'br': true });
			runs.push(...readRuns(p, true));
		});
		// הרווח שהעורך שם אחרי מספר ההערה
		let skip = 0;
		if (runs[0]?.['t']) {
			const text = runs[0]['t'].replace(/^\s+/, '');
			skip = runs[0]['t'].length - text.length;
			runs[0]['t'] = text;
			if (!text) runs.shift();
		}
		skips.set(foot.GetId(), skip);
		return { 'note': foot.GetId(), 'sys': end ? 'end' : api.systemOf(foot), 'runs': runs };
	};

	const ALIGN = { [align_Center]: 'center', [align_Justify]: 'justify', [align_Left]: 'left', [align_Right]: 'right' };

	/** מה שנקבע לפסקה, או לסגנון שלה, ושונה מהטקסט הרגיל: הזחות במילימטרים, מרווחים בנקודות, גופן, גודל ורקע */
	const readShape = ({ ParaPr: pr, TextPr: text }, { ParaPr: base, TextPr: plain }) => {
		const out = {},
			pt = mm => Math.round((mm * 720) / 25.4) / 10,
			put = (key, value, usual) => {
				if (value !== undefined && Math.abs(value - (usual || 0)) > 0.05) out[key] = Math.round(value * 10) / 10;
			};
		put('start', pr.Ind.Left, base.Ind.Left);
		put('end', pr.Ind.Right, base.Ind.Right);
		put('first', pr.Ind.FirstLine, base.Ind.FirstLine);
		if (!pr.Spacing.BeforeAutoSpacing) put('before', pt(pr.Spacing.Before), pt(base.Spacing.Before));
		if (!pr.Spacing.AfterAutoSpacing) put('after', pt(pr.Spacing.After), pt(base.Spacing.After));
		if (pr.Spacing.LineRule === Asc.linerule_Auto && base.Spacing.LineRule === Asc.linerule_Auto && Math.abs(pr.Spacing.Line - base.Spacing.Line) > 0.01) out['line'] = pr.Spacing.Line / base.Spacing.Line;
		if (text.RFonts.CS?.Name !== plain.RFonts.CS?.Name) out['font'] = text.RFonts.CS?.Name;
		if (text.FontSizeCS !== plain.FontSizeCS) out['size'] = text.FontSizeCS;
		if (pr.Shd && !pr.Shd.IsNil()) out['shade'] = hex(pr.Shd.GetSimpleColor(logic().GetTheme(), logic().GetColorMap()));
		if (pr.KeepNext) out['next'] = true;
		if (pr.KeepLines) out['whole'] = true;
		return out;
	};

	const readParagraph = p => {
		const name = logic().GetStyles().Get_Name(p.Style_Get()) || '';
		if (/^toc \d$/i.test(name)) return { 'id': p.GetId(), 'kind': 'toc', 'level': +name.slice(4) };
		const compiled = p.Get_CompiledPr2(false),
			pr = compiled.ParaPr,
			usual = normal(),
			level = p.GetOutlineLvl(),
			label = p.GetNumberingText?.(false),
			body = level === undefined || level === null || level > 8;
		// בפסקה מימין לשמאל "שמאל" במסמך הוא צד ההתחלה. יישור שלא נקבע במפורש, ושווה לזה של הטקסט הרגיל, נקבע בעימוד
		const side = pr.Bidi ? { 'left': 'right', 'right': 'left' }[ALIGN[pr.Jc]] || ALIGN[pr.Jc] : ALIGN[pr.Jc];
		return {
			'id': p.GetId(),
			'kind': 'p',
			'style': name,
			'level': body ? 0 : level + 1,
			'align': pr.Jc === usual.ParaPr.Jc && pr.Jc !== align_Center && p.Pr.Jc === undefined ? '' : side || 'justify',
			'shape': body ? readShape(compiled, usual) : {},
			'rtl': !!pr.Bidi,
			'page': !!pr.PageBreakBefore,
			'label': label || '',
			'polish': api.readMarks(p),
			'runs': readRuns(p, false, body && usual.TextPr)
		};
	};

	/** הקווים של הטבלה, בשמות של המנוע: all, outer, inner, horiz או none. צירוף אחר – ריק, ואז מצוירים כל הקווים */
	const readLines = t => {
		const seen = { 'out': new Set(), 'ends': new Set(), 'across': new Set(), 'down': new Set() },
			last = t.GetRowsCount() - 1;
		for (let r = 0; r <= last; r++) {
			const row = t.GetRow(r),
				end = row.GetCellsCount() - 1;
			for (let c = 0; c <= end; c++) {
				const cell = row.GetCell(c),
					has = (x, side) => (x?.GetBorder(side)?.Value ?? border_None) !== border_None,
					on = side => has(cell, side);
				// קו פנימי יכול להיות רשום באחד משני התאים שהוא ביניהם
				seen[c === end ? 'ends' : 'down'].add(on(1) || (c < end && has(row.GetCell(c + 1), 3)));
				if (!c) seen['ends'].add(on(3));
				if (cell.GetVMerge() === vmerge_Continue) continue;
				seen[r ? 'across' : 'out'].add(on(0) || (!!r && has(t.GetCellByStartGridCol(r - 1, row.GetCellInfo(c)?.StartGridCol), 2)));
				if (r === last) seen['out'].add(on(2));
			}
		}
		// true – בכולם, false – באף אחד, null – מעורב. כשאין קווים כאלה (שורה או עמודה אחת) הם כמו כל השאר
		const of = (set, usual) => (set.size > 1 ? null : set.size ? [...set][0] : usual),
			out = of(seen['out']),
			ends = of(seen['ends']),
			across = of(seen['across'], of(seen['down'], out)),
			down = of(seen['down'], across);
		const key = [out, ends, across, down].map(x => (x === null ? '?' : +x)).join('');
		return { '1111': 'all', '1100': 'outer', '0011': 'inner', '1010': 'horiz', '0000': 'none' }[key] || '';
	};

	const VALIGN = { [vertalignjc_Center]: 'middle', [vertalignjc_Bottom]: 'bottom' };

	const readTable = t => {
		const rows = [],
			grid = t.TableGridCalc || [],
			total = grid.reduce((a, b) => a + b, 0);
		let top = true; // שורת כותרת חוזרת בראש כל עמוד רק כשהיא בתחילת הטבלה
		for (let r = 0; r < t.GetRowsCount(); r++) {
			const row = t.GetRow(r),
				cells = [];
			top &&= !!row.IsHeader();
			for (let c = 0; c < row.GetCellsCount(); c++) {
				const cell = row.GetCell(c);
				if (cell.GetVMerge() === vmerge_Continue) continue;
				const from = row.GetCellInfo(c)?.StartGridCol ?? -1,
					shade = cell.Get_Shd(),
					tall = t.GetVMergeCount(c, r),
					valign = VALIGN[cell.Get_VAlign()];
				cells.push({
					...(shade && !shade.IsNil() && { 'background': hex(shade.GetSimpleColor(logic().GetTheme(), logic().GetColorMap())) }),
					...(valign && { 'valign': valign }),
					...(tall > 1 && { 'tall': tall }),
					...(top && { 'header': true }),
					'span': cell.GetGridSpan(),
					// אלפיות מרוחב הטבלה, לכל עמודה שהתא תופס
					'w': from >= 0 && total ? grid.slice(from, from + cell.GetGridSpan()).map(w => Math.round((w / total) * 1000)) : null,
					'paras': cell.GetContent().GetAllParagraphs().map(readParagraph)
				});
			}
			rows.push(cells);
		}
		return { 'id': t.GetId(), 'kind': 'table', 'lines': readLines(t), 'rows': rows };
	};

	const readBlock = item => {
		if (item instanceof Paragraph) return [readParagraph(item)];
		if (item instanceof CTable) return [readTable(item)];
		// פקד תוכן: הפסקאות שבתוכו
		if (item.GetAllParagraphs) return item.GetAllParagraphs().map(readParagraph);
		return [];
	};

	/** הגופן, הגודל והיישור של ארבע רמות הכותרות */
	const heads = () => {
		const styles = logic().GetStyles();
		return [0, 1, 2, 3].map(level => {
			const { TextPr: text, ParaPr: para } = styles.Get_Pr(styles.Get_Default_Heading(level), styletype_Paragraph),
				start = para.Bidi === false ? 'left' : 'right';
			return {
				'font': text.RFonts.CS?.Name || '',
				'size': text.FontSizeCS || 0,
				'align': para.Jc === align_Center ? 'center' : para.Jc === align_Right ? (start === 'right' ? 'left' : 'right') : start
			};
		});
	};

	/** @returns {any} מה שהשתנה מאז הקריאה הקודמת, או null */
	const read = () => {
		const start = performance.now(),
			doc = logic(),
			whole = all,
			ids = order || whole ? doc.Content.map(x => x.GetId()) : null,
			blocks = {};
		if (whole) {
			reads = new Map();
			skips.clear();
		}
		const wanted = whole ? doc.Content : [...changed].map(id => AscCommon.g_oTableId.Get_ById(id));
		const items = new Set(wanted.filter(x => x && x.Parent instanceof CDocument));
		if (ids && !whole) for (const x of doc.Content) if (!reads.has(x.GetId())) items.add(x);
		let count = 0;
		for (const item of items) {
			const data = readBlock(item),
				key = JSON.stringify(data);
			if (reads.get(item.GetId()) === key) continue;
			reads.set(item.GetId(), key);
			blocks[item.GetId()] = data;
			count++;
		}
		if (ids) {
			const alive = new Set(ids);
			for (const id of reads.keys()) if (!alive.has(id)) reads.delete(id);
		}
		changed = new Set();
		order = all = false;
		if (!count && !ids) return null;
		const { TextPr: text, ParaPr: plain } = normal(),
			gap = plain.Spacing;
		return {
			'whole': whole,
			'order': ids,
			'blocks': blocks,
			'systems': api['systems'](),
			'page': api.readPage(),
			'heads': heads(),
			'base': { 'font': text.RFonts.CS?.Name || '', 'size': text.FontSizeCS || 0, 'line': gap.LineRule === Asc.linerule_Auto ? gap.Line : 0, 'after': gap.AfterAutoSpacing ? 0 : Math.round((gap.After * 720) / 25.4) / 10 },
			'ms': Math.round(performance.now() - start)
		};
	};

	const send = () => {
		clearTimeout(timer);
		timer = 0;
		if (!listener) return;
		const doc = logic();
		// באמצע פעולה, או כשהעורך עוד מחשב עמודים, המתנה קצרה עדיפה על קריאה של מצב ביניים
		if (doc.IsActionStarted?.()) return wake();
		const data = read();
		if (data) listener(data);
	};
	/** מספר שגדל בכל שינוי: כך יודעים אם המסמך השתנה מאז שהתחילה שמירה */
	api['edits'] = () => edits;

	api.edited = () => edits++;
	Object.assign(api, { eachItem, unitsOf, skips });

	/** שולח עכשיו את מה שהשתנה, כדי שהטקסט יגיע לעימוד לפני הסמן */
	api['flush'] = () => {
		if (timer) send();
	};

	api['listen'] = fn => {
		listener = fn;
		all = true;
		wake();
	};

	/** מעבר לפסקה או להערה, אחרי לחיצה בחלונית */
	api['goTo'] = id => {
		const item = AscCommon.g_oTableId.Get_ById(id),
			doc = logic();
		if (!item) return false;
		doc.RemoveSelection();
		if (item instanceof CFootEndnote) item.GotoFootnote?.() || item.SetThisElementCurrent?.();
		else {
			item.MoveCursorToStartPos(false);
			item.SetThisElementCurrent?.() || item.Document_SetThisElementCurrent?.(true);
		}
		doc.UpdateSelection();
		doc.UpdateInterface();
		Asc.editor.WordControl.m_oDrawingDocument && doc.RecalculateCurPos();
		return true;
	};
	/** הפסקה של הסמן, כדי שהחלונית תציג את העמוד שלה */
	api['caret'] = () => {
		const top = topOf(logic().GetCurrentParagraph());
		return top ? top.GetId() : null;
	};
})(window);
