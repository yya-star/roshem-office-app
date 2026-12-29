// SPDX-License-Identifier: AGPL-3.0-only
// הדף של המסמך: גודל, שוליים, וכותרות עליונות ותחתונות כשלושה אזורים – ימין, מרכז ושמאל – עם שדות של מספר עמוד
(function (window) {
	'use strict';

	const api = window['RoshemEditor'];
	const logic = () => Asc.editor.WordControl.m_oLogicDocument;
	const HEBREW = /[\u0590-\u05FF\uFB1D-\uFB4F]/;

	/** שדה של Word ← שדה של העימוד. null – שדה שאין לו מקבילה, ומוצגת התוצאה האחרונה שלו */
	const fieldOf = code => {
		const [name, ...more] = code.trim().split(/\s+/),
			rest = more.join(' ');
		switch (name.toUpperCase()) {
			case 'PAGE':
				return '{עמוד}';
			case 'NUMPAGES':
			case 'SECTIONPAGES':
				return '{עמודים}';
			case 'TITLE':
				return '{שם}';
			case 'STYLEREF':
				return /1/.test(rest) ? '{כותרת 1}' : /2/.test(rest) ? '{כותרת 2}' : '{פרק}';
		}
		return null;
	};

	/** @returns {{ text: string, look: any }} */
	const readLine = p => {
		const fields = []; // code – הקוד שנאסף, shown – הטקסט המקביל, result – כבר אחרי הקוד
		let text = '',
			look = null;
		p.CheckRunContent(run => {
			const pr = run.Get_CompiledPr(false);
			if (run.GetReviewType() === reviewtype_Remove || pr.Vanish) return false;
			for (const item of run.Content) {
				const open = fields[fields.length - 1];
				let c = '';
				switch (item.Type) {
					case para_FieldChar:
						if (item.IsBegin()) fields.push({ code: '', shown: null, result: false });
						else if (open && !open.result) {
							open.shown = fieldOf(open.code);
							open.result = true;
							c = open.shown || '';
						}
						if (item.IsEnd()) fields.pop();
						if (c) text += c;
						continue;
					case para_InstrText:
						if (open) open.code += String.fromCodePoint(item.Value);
						continue;
					case para_Text:
					case para_Space:
						c = String.fromCodePoint(item.Value);
						break;
					case para_Tab:
						c = '\t';
						break;
					case para_NewLine:
						c = ' ';
						break;
					case para_PageNum:
						c = '{עמוד}';
						break;
					case para_PageCount:
						c = '{עמודים}';
						break;
				}
				if (!c || fields.some(f => !f.result || f.shown)) continue;
				text += c;
				if (!look && c.trim()) {
					const cs = HEBREW.test(c) || c[0] === '{';
					look = { 'font': (cs ? pr.RFonts.CS : pr.RFonts.Ascii)?.Name || '', 'size': (cs ? pr.FontSizeCS : pr.FontSize) || 0 };
				}
			}
			return false;
		});
		return { text, look };
	};

	/** טאבים מחלקים את השורה: שניים – לשלושה אזורים, ואחד – לפי העצירה הראשונה שהוגדרה */
	const areasOf = (p, text) => {
		const pr = p.Get_CompiledPr2(false).ParaPr,
			parts = text.split('\t').map(t => t.trim()),
			line = ['', '', ''];
		if (parts.length > 2) [line[0], line[1], line[2]] = [parts[0], parts[1], parts.slice(2).filter(Boolean).join(' ')];
		else if (parts.length === 2) {
			const stop = pr.Tabs.Tabs[0];
			line[0] = parts[0];
			line[pr.Tabs.Tabs.length > 1 && stop.Value === tab_Center ? 1 : 2] = parts[1];
		} else line[{ [align_Center]: 1, [align_Right]: 2 }[pr.Jc] || 0] = parts[0];
		// בפסקה מימין לשמאל ההתחלה היא בימין
		return pr.Bidi ? line : line.reverse();
	};

	/** @returns {any} zones – ימין, מרכז, שמאל; null – אין כותרת, או שהיא ריקה */
	const readPart = part => {
		if (!part) return null;
		const zones = ['', '', ''];
		let look = null,
			rule = false;
		const add = line => line.forEach((t, i) => t && (zones[i] += (zones[i] ? ' ' : '') + t));
		const lineOf = p => {
			const { text, look: own } = readLine(p);
			look = look || own;
			const { Brd } = p.Get_CompiledPr2(false).ParaPr;
			rule = rule || [Brd.Bottom, Brd.Top].some(b => b && !b.IsNone());
			return areasOf(p, text);
		};
		for (const item of part.Content.Content) {
			if (item instanceof CTable && item.GetRowsCount() === 1 && [2, 3].includes(item.GetRow(0).GetCellsCount())) {
				const n = item.GetRow(0).GetCellsCount(),
					cells = [];
				for (let i = 0; i < n; i++) cells.push(item.GetRow(0).GetCell(i).GetContent().GetAllParagraphs().map(lineOf).flat().filter(Boolean).join(' '));
				if (!item.IsBidi?.() && !item.Get_CompiledPr(false).TablePr.Bidi) cells.reverse();
				add(n === 3 ? cells : [cells[0], '', cells[1]]);
			} else for (const p of item instanceof Paragraph ? [item] : item.GetAllParagraphs()) add(lineOf(p));
		}
		return zones.some(Boolean) ? { 'zones': zones, 'look': look, 'rule': rule } : null;
	};

	/** הכותרות של כל מקטע, או null כשהן אותן כותרות בכולם. מה שחסר במקטע נלקח מזה שלפניו */
	const headsOf = info => {
		const now = {},
			read = new Map(),
			out = [];
		for (let i = 0; i < info.GetCount(); i++) {
			const s = info.GetSectPrByIndex(i);
			for (const [kind, isFirst, isEven] of [['odd', false, false], ['even', false, true], ['first', true, false]])
				for (const [side, head] of [['top', true], ['bottom', false]]) {
					const part = s.GetHdrFtr(head, isFirst, isEven);
					if (!part) continue;
					if (!read.has(part)) read.set(part, readPart(part));
					now[kind + side] = read.get(part);
				}
			const both = kind => ({ 'top': now[kind + 'top'] || null, 'bottom': now[kind + 'bottom'] || null });
			out.push({ 'odd': both('odd'), 'even': EvenAndOddHeaders ? both('even') : null, 'first': s.IsTitlePage() ? both('first') : null });
		}
		// עמוד ראשון שונה הוא של כל מקטע לעצמו, ולכן גם הוא מבדיל ביניהם
		return out.some(h => h['first'] || JSON.stringify(h) !== JSON.stringify(out[0])) && out.length > 1 ? out : null;
	};

	api.readPage = () => {
		const doc = logic(),
			info = doc.SectionsInfo,
			first = info.GetSectPrByIndex(0);
		let from = first;
		// כשיש כמה מקטעים: הכותרות של הראשון שיש לו. מקטע בלי כותרת משלו ממשיך את הקודם
		for (let i = 0; i < info.GetCount(); i++) {
			const s = info.GetSectPrByIndex(i);
			if (s.GetHdrFtr(true, false, false) || s.GetHdrFtr(false, false, false)) {
				from = s;
				break;
			}
		}
		const part = (head, isFirst, isEven) => readPart(from.GetHdrFtr(head, isFirst, isEven));
		const both = (isFirst, isEven) => ({ 'top': part(true, isFirst, isEven), 'bottom': part(false, isFirst, isEven) });
		const m = first.PageMargins,
			format = from.GetPageNumFormat(),
			mm = v => Math.round(v * 10) / 10;
		// איפה מתחיל כל מקטע, ואיך: בעמוד חדש או ברצף, ובכמה טורים
		const START = { [Asc.c_oAscSectionBreakType.Continuous]: 'continuous', [Asc.c_oAscSectionBreakType.OddPage]: 'odd', [Asc.c_oAscSectionBreakType.EvenPage]: 'even' },
			sections = [],
			heads = headsOf(info);
		for (let i = 0; i < info.GetCount(); i++) {
			const s = info.GetSectPrByIndex(i),
				prev = i && info.Elements[i - 1].Paragraph,
				next = prev && doc.Content[doc.Content.indexOf(prev) + 1],
				c = s.Columns;
			if (i && !next) continue;
			sections.push({
				'before': next ? next.GetId() : '',
				'after': next ? prev.GetId() : '',
				'heads': heads && heads[i],
				'start': START[s.Type] || 'page',
				'cols': Math.min(6, Math.max(1, c.EqualWidth ? c.Num : c.Cols.length || 1)),
				'gap': mm(c.EqualWidth ? c.Space : c.Cols[0]?.Space || c.Space),
				'rule': !!c.Sep
			});
		}
		return {
			'sections': sections,
			'w': mm(first.PageSize.W),
			'h': mm(first.PageSize.H),
			'top': mm(m.Top),
			'bottom': mm(m.Bottom),
			'left': mm(m.Left),
			'right': mm(m.Right),
			'gutter': mm(m.Gutter || 0),
			'head': mm(m.Header),
			'foot': mm(m.Footer),
			'mirror': doc.IsMirrorMargins(),
			'start': Math.max(1, first.GetPageNumStart()),
			'letters': format === Asc.c_oAscNumberingFormat.Hebrew1 || format === Asc.c_oAscNumberingFormat.Hebrew2,
			'odd': both(false, false),
			'even': EvenAndOddHeaders ? both(false, true) : null,
			'first': from.IsTitlePage() ? both(true, false) : null
		};
	};
})(window);
