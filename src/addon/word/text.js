// SPDX-License-Identifier: AGPL-3.0-only
// הטקסט של כל החיבור ושינויים בו, לחיפוש ולכלי הטקסט. המקומות נמדדים כמו ב־cursor.js: תו אחד בטקסט הוא תו אחד בספירה
(function (window) {
	'use strict';

	const api = window['RoshemEditor'];
	const logic = () => Asc.editor.WordControl.m_oLogicDocument;
	const { eachItem, unitsOf, resolve, locate, placeOf, select, stand } = api;

	const HEBREW = /[\u0590-\u05FF\uFB1D-\uFB4F]/;
	// תווי בקרה למה שאינו אות: ציון של הערה, תמונה, ומעברים
	const NOTE = '\u0002',
		PICTURE = '\ufffc',
		PARAGRAPH = '\r',
		BREAKS = /[\r\f\v]/; // מה שנכתב רק בדרך ההקלדה של העורך

	const hex = c => '#' + [c.r, c.g, c.b].map(v => v.toString(16).padStart(2, '0')).join('');

	const charOf = item => {
		switch (item.Type) {
			case para_Text:
			case para_Space:
				return String.fromCodePoint(item.Value);
			case para_Tab:
				return '\t';
			case para_NewLine:
				return item.IsPageBreak() ? '\f' : item.IsColumnBreak() ? '\v' : '\n';
			case para_Drawing:
				return PICTURE;
		}
		return NOTE;
	};

	const lookOf = (run, text) => {
		const pr = run.Get_CompiledPr(false),
			// בקטע מימין לשמאל גם מספרים וסימני פיסוק נכתבים בגופן של העברית
			cs = HEBREW.test(text) || !!(pr.RTL || pr.CS);
		return {
			'b': !!(cs ? pr.BoldCS : pr.Bold),
			'i': !!(cs ? pr.ItalicCS : pr.Italic),
			'u': !!pr.Underline,
			'f': (cs ? pr.RFonts.CS : pr.RFonts.Ascii)?.Name || '',
			'z': (cs ? pr.FontSizeCS : pr.FontSize) || 0,
			'k': pr.Color && !pr.Color.Auto ? hex(pr.Color) : '',
			'c': run.Get_RStyle() || '',
			'v': pr.VertAlign === AscCommon.vertalign_SuperScript ? 'sup' : ''
		};
	};

	/** looks – [מאיזה תו, עיצוב] לכל קטע; notes – [תו, מזהה] לכל ציון של הערה */
	const readText = (p, inNote, looks, notes, shift) => {
		let text = '',
			own = '';
		eachItem(
			p,
			item => {
				if (item.Type === para_End || !unitsOf(item, inNote)) return;
				const c = charOf(item);
				if (c === NOTE) notes.push([shift + text.length + own.length, item.GetFootnote().GetId()]);
				own += c;
			},
			null,
			run => {
				if (!own) return;
				if (looks) looks.push([shift + text.length, lookOf(run, own)]);
				text += own;
				own = '';
			}
		);
		return text + own;
	};

	api.readText = readText;

	/**
	 * הפסקאות לפי הסדר, ואחרי כל אחת ההערות שמסומנות בה
	 * @param {boolean} withLook גם העיצוב של כל קטע
	 * @returns {any} box – התוכן שהפסקה בתוכו: רק בין פסקאות של אותו תוכן יש מעבר פסקה
	 */
	api['texts'] = withLook => {
		const doc = logic(),
			out = [];
		const readNote = id => {
			const note = AscCommon.g_oTableId.Get_ById(id),
				looks = withLook ? [] : null,
				list = note.GetAllParagraphs();
			let text = '';
			list.forEach((p, i) => {
				if (i) text += PARAGRAPH;
				text += readText(p, true, looks, [], text.length);
			});
			// הרווח שאחרי מספר ההערה אינו חלק מהטקסט שלה
			if (!api.skips.has(id)) api.skips.set(id, text.length - text.replace(/^\s+/, '').length);
			const skip = api.skips.get(id);
			out.push({
				'id': id,
				'box': id,
				'sys': note.Parent === doc.GetEndnotesController() ? 'end' : api.systemOf(note),
				'style': list[0]?.Style_Get() || '',
				'text': text.slice(skip),
				'looks': looks && looks.map(([at, l]) => [Math.max(0, at - skip), l]),
				'notes': []
			});
		};
		const readParagraph = p => {
			const looks = withLook ? [] : null,
				notes = [],
				text = readText(p, false, looks, notes, 0),
				level = p.GetOutlineLvl();
			out.push({
				'id': p.GetId(),
				'box': p.Parent.GetId(),
				'sys': '',
				'style': p.Style_Get() || doc.GetStyles().Get_Default_Paragraph(),
				'level': level === undefined || level === null || level > 8 ? 0 : level + 1,
				'center': p.Get_CompiledPr2(false).ParaPr.Jc === align_Center,
				'text': text,
				'looks': looks,
				'notes': notes
			});
			for (const [, id] of notes) readNote(id);
		};
		for (const item of doc.Content)
			if (item instanceof Paragraph) readParagraph(item);
			else for (const p of item.GetAllParagraphs()) readParagraph(p);
		return out;
	};

	/** התמונות שבגוף ובהערות: המקום, הרוחב במילימטרים, הקובץ, והחלק ממנו שמוצג לרוחב */
	api['pictures'] = () => {
		const doc = logic(),
			out = [];
		const read = (p, id, inNote, shift) => {
			let unit = 0;
			eachItem(p, item => {
				const n = item.Type === para_End ? 0 : unitsOf(item, inNote),
					shape = item.Type === para_Drawing && item.GraphicObj,
					fill = shape && shape.getObjectType() === AscDFH.historyitem_type_ImageShape && shape.blipFill;
				if (fill?.RasterImageId)
					out.push({ 'id': id, 'unit': shift + unit, 'mm': item.Extent.W, 'src': AscCommon.getFullImageSrc2(fill.RasterImageId), 'part': fill.srcRect ? (fill.srcRect.r - fill.srcRect.l) / 100 : 1 });
				unit += n;
			});
			return unit;
		};
		for (const { 'id': id, 'sys': sys } of api['texts'](false)) {
			const at = AscCommon.g_oTableId.Get_ById(id);
			if (!sys) {
				read(at, id, false, 0);
				continue;
			}
			let sum = -(api.skips.get(id) || 0);
			at.GetAllParagraphs().forEach((p, i) => (sum += (i ? 1 : 0) + read(p, id, true, sum + (i ? 1 : 0))));
		}
		return out;
	};

	/** הסגנון של כותרת ברמה הזו, ו־0 – של טקסט רגיל */
	api['headStyle'] = level => {
		const styles = logic().GetStyles();
		return level ? styles.Get_Default_Heading(level - 1) : styles.Get_Default_Paragraph();
	};

	/** הסגנונות שאפשר לבחור: אלה שבשימוש, ואלה שמוצגים ברשימת הסגנונות */
	api['styles'] = () => {
		const styles = logic().GetStyles(),
			out = { 'para': [], 'char': [] };
		for (const id in styles.Style) {
			const s = styles.Style[id],
				list = { [styletype_Paragraph]: out['para'], [styletype_Character]: out['char'] }[s.GetType()];
			if (list && !s.GetHidden()) list.push({ 'id': id, 'name': AscCommon.translateManager.getValue(s.GetName()), 'quick': !!s.GetQFormat() });
		}
		return out;
	};

	// ---------- שינויים ----------
	/** הטקסט של פסקה או של הערה, באותה ספירה של texts */
	const textOf = id => {
		const item = AscCommon.g_oTableId.Get_ById(id);
		if (item instanceof Paragraph) return readText(item, false, null, [], 0);
		const list = item.GetAllParagraphs().map(p => readText(p, true, null, [], 0));
		return list.join(PARAGRAPH).slice(api.skips.get(id) || 0);
	};
	/** הקטעים שבין ציוני ההערות והתמונות, מ־start עד end @returns {any[][]} */
	const between = (start, end) => {
		const ids = [start['id']],
			out = [];
		if (end['id'] !== start['id']) {
			const box = AscCommon.g_oTableId.Get_ById(start['id']).GetParent();
			let i = AscCommon.g_oTableId.Get_ById(start['id']).GetIndex();
			while (ids[ids.length - 1] !== end['id'] && ++i < box.GetElementsCount()) ids.push(box.GetElement(i).GetId());
		}
		let from = start;
		for (const id of ids) {
			const text = textOf(id),
				to = id === end['id'] ? end['unit'] : text.length;
			for (let i = id === start['id'] ? start['unit'] : 0; i < to; i++) {
				if (text[i] !== NOTE && text[i] !== PICTURE) continue;
				out.push([from, { 'id': id, 'unit': i }]);
				from = { 'id': id, 'unit': i + 1 };
			}
		}
		return [...out, [from, end]];
	};
	const empty = ([a, b]) => a['id'] === b['id'] && a['unit'] === b['unit'];

	const textPr = look => {
		const pr = {};
		if (look['b'] !== undefined) pr.Bold = pr.BoldCS = look['b'];
		if (look['i'] !== undefined) pr.Italic = pr.ItalicCS = look['i'];
		if (look['u'] !== undefined) pr.Underline = look['u'];
		if (look['z']) pr.FontSize = pr.FontSizeCS = look['z'];
		if (look['f']) {
			const f = { Name: look['f'], Index: -1 };
			pr.RFonts = { Ascii: f, HAnsi: f, CS: f, EastAsia: f };
		}
		if (look['k']) {
			const v = parseInt(look['k'].slice(1), 16);
			pr.Color = { r: v >> 16, g: (v >> 8) & 255, b: v & 255 };
		}
		return pr;
	};
	/** @returns {any} עיצוב להחלה; c ריק מסיר את סגנון התו */
	const applied = look => {
		const pr = new AscWord.ParaTextPr(textPr(look));
		if (look['c'] !== undefined) pr.Value.RStyle = look['c'] || null;
		return pr;
	};

	const itemsIn = (p, from, to, inNote) => {
		const out = [];
		let sum = 0;
		eachItem(p, (item, run, i) => {
			const n = item.Type === para_End ? 0 : unitsOf(item, inNote);
			if (!n) return;
			if (sum >= to) return true;
			if (sum >= from) out.push({ run, i, mark: item.Type === para_FootnoteReference || item.Type === para_EndnoteReference });
			sum += n;
		});
		return out;
	};

	/** הטקסט החדש מקבל את העיצוב של התו הראשון שהוחלף */
	const put = (p, from, to, inNote, text) => {
		const items = itemsIn(p, from, to, inNote),
			first = items[0];
		for (let k = items.length; k--; ) items[k].run.RemoveFromContent(items[k].i, 1, true);
		if (!text) return;
		if (first && !first.mark) return first.run.AddText(text, first.i);
		const at = api.writable(locate(p, from, inNote));
		at.run.AddText(text, at.index);
	};

	/** טקסט בכמה עיצובים במקום אחד: כל קטע הוא העיצוב שסביבו, ועליו מה שלו */
	const putRuns = (p, unit, inNote, parts) => {
		const at = api.writable(locate(p, unit, inNote)),
			parent = at.run.GetParent(),
			pos = at.run.GetPosInParent(parent),
			base = at.run.Pr.Copy();
		at.run.Split2(at.index, parent, pos);
		parts.forEach(({ 't': text, 'l': look }, i) => {
			const run = new ParaRun(p, false);
			run.SetPr(base.Copy());
			run.AddText(text);
			parent.AddToContent(pos + 1 + i, run);
			if (look) paint(run, look);
		});
	};
	const paint = (run, look) => {
		const pr = new CTextPr();
		pr.Set_FromObject(textPr(look));
		run.ApplyPr(pr);
	};

	/** דרך הסימון של העורך: מעבר פסקה, או מעקב שינויים, שבו הטקסט הישן נשאר מסומן כמחוק */
	const type = (from, to, text, join = !!text) => {
		const doc = logic();
		if (select(from, to)) doc.Remove(1, !join, false, join);
		else stand(from);
		write(text);
	};
	/** מעבר עמוד ומעבר טור יש רק בגוף עצמו. בהערה ובתא של טבלה זו שבירת שורה */
	const breakOf = c => (c === '\n' || !(logic().GetCurrentParagraph()?.Parent instanceof CDocument) ? AscWord.break_Line : c === '\f' ? AscWord.break_Page : AscWord.break_Column);
	const write = text => {
		const doc = logic();
		text.split(PARAGRAPH).forEach((part, i) => {
			if (i) doc.AddNewParagraph(false, true);
			for (const c of part) {
				const code = c.codePointAt(0);
				doc.AddToParagraph(
					c === '\t' ? new AscWord.CRunTab() : c === '\n' || BREAKS.test(c) ? new AscWord.CRunBreak(breakOf(c)) : AscCommon.IsSpace(code) ? new AscWord.CRunSpace(code) : new AscWord.CRunText(code),
					false
				);
			}
		});
	};

	/** טקסט במקום הסמן, או במקום מה שמסומן */
	api['insert'] = text => {
		const doc = logic();
		if (!doc.CanEdit()) return false;
		doc.StartAction(AscDFH.historydescription_Document_AddLetter);
		try {
			if (doc.IsSelectionUse()) doc.Remove(1, false, false, true);
			write(text);
		} finally {
			doc.Recalculate();
			doc.FinalizeAction();
		}
		return true;
	};

	/** פסקאות שלמות, מ־first ועד last באותו תוכן, יורדות בלי להשאיר שורה ריקה */
	const drop = (first, last) => {
		const [a, b] = [first, last].map(id => AscCommon.g_oTableId.Get_ById(id)),
			box = a.GetParent(),
			from = a.GetIndex(),
			before = box.GetElement(from - 1);
		let to = b.GetIndex();
		// מסמך ותא נגמרים תמיד בפסקה
		if (to === box.GetElementsCount() - 1 && !(before instanceof Paragraph)) {
			put(b, 0, Infinity, false, '');
			to--;
		}
		const remove = (i, z) => z >= i && box.RemoveFromContent(i, z - i + 1, true);
		// מעבר מקטע שעמד בתוך הפירוש נשאר בסוף הטקסט שלו. כשיש כמה, הראשון הוא של המקטע שהטקסט בתוכו
		let at = from;
		while (at <= to && !box.GetElement(at).Get_SectionPr?.()) at++;
		if (at <= to && !(before instanceof Paragraph)) {
			// אחרי טבלה אין פסקה שתישא אותו
			put(box.GetElement(at), 0, Infinity, false, '');
			remove(at + 1, to);
			remove(from, at - 1);
			return true;
		}
		if (at <= to && !before.Get_SectionPr()) {
			const p = box.GetElement(at),
				section = p.Get_SectionPr();
			p.Set_SectionPr(undefined, true);
			before.Set_SectionPr(section, true);
			// המקטע האחרון נשאר ריק, ובלי זה היה פותח עמוד
			if (box === logic() && to === box.GetElementsCount() - 1) box.SectPr.Set_Type(Asc.c_oAscSectionBreakType.Continuous);
		}
		remove(from, to);
		return true;
	};

	/** מחליף את הטקסט שבין שני מקומות. join – שתי פסקאות שביניהן נעשות אחת גם כשאין טקסט חדש */
	const swap = (start, end, text, join) => {
		const a = resolve(start),
			b = resolve(end);
		if (a.p === b.p && !BREAKS.test(text) && !logic().IsTrackRevisions()) put(a.p, a.unit, b.unit, a.inNote, text);
		else type(placeOf(start), placeOf(end), text, join);
	};
	/** טקסט לפני מקום, בעיצוב של התו שאחריו */
	const lead = (at, text) => {
		const { p, unit, inNote } = resolve(at),
			next = itemsIn(p, unit, unit + 1, inNote)[0];
		if (next && !next.mark && !BREAKS.test(text) && !logic().IsTrackRevisions()) next.run.AddText(text, next.i);
		else swap(at, at, text);
	};
	/** ציוני הערות ותמונות שבתוך מה שהוחלף נשארים: הטקסט החדש בא במקום הטקסט הראשון שביניהם, והשאר יורד. מהסוף, כדי שהמקומות יישארו נכונים @returns {number} כמה נשארו */
	const swapAround = (start, end, text) => {
		const parts = between(start, end),
			at = Math.max(0, parts.findIndex(x => !empty(x)));
		for (let i = parts.length; i--; ) if (i === at || !empty(parts[i])) swap(...parts[i], i === at ? text : '', !!text);
		return parts.length - 1;
	};

	const one = e => {
		if (e['drop']) return drop(e['id'], e['last']);
		const doc = logic(),
			start = { 'id': e['id'], 'unit': e['from'] },
			end = { 'id': e['last'] || e['id'], 'unit': e['to'] };
		let a = resolve(start),
			b = resolve(end);
		if (!a || !b) return false;
		let kept = 0;
		const text = e['text'],
			around = e['around'],
			simple = a.p === b.p;
		if (e['note']) return toNote(e, a, b);
		if (e['parts']) {
			put(a.p, a.unit, b.unit, a.inNote, '');
			putRuns(a.p, a.unit, a.inNote, e['parts']);
			return true;
		}
		if (text !== undefined && text !== null) {
			if (e['objects']) swap(start, end, text);
			else kept = swapAround(start, end, text);
		}
		// מה שנמצא נשאר כמו שהוא, עם העיצוב וההערות שבו, והטקסט נוסף לפניו ואחריו
		if (around?.[1]) swap(end, end, around[1]);
		if (around?.[0]) lead(start, around[0]);
		if (e['para'])
			for (const p of new Set([a.p, simple ? a.p : b.p])) {
				p.Style_Add(e['para']);
				// רמה שנקבעה לפסקה עצמה הייתה גוברת על הסגנון
				if (p.Pr.OutlineLvl !== undefined) p.SetOutlineLvl(undefined);
			}
		if (e['look']) {
			const own = around ? around.join('') : text || '',
				to = text === undefined || text === null ? { 'id': end['id'], 'unit': end['unit'] + (simple ? own.length : (around?.[1] || '').length) } : { 'id': e['id'], 'unit': e['from'] + own.length + kept };
			if (!own.includes(PARAGRAPH) && select(placeOf(start), placeOf(to))) doc.AddToParagraph(applied(e['look']), false);
		}
		return true;
	};

	/** הטקסט שבין from ל־to יוצא מהגוף ונכנס להערה חדשה במקומו */
	const toNote = (e, a, b) => {
		put(a.p, a.unit, b.unit, false, '');
		if (!stand(locate(a.p, a.unit, false))) return false;
		const note = api.makeNote(e['note']);
		if (!note) return false;
		const first = note.GetFirstParagraph();
		let p = first;
		for (const { 't': text, 'l': look } of e['parts']) {
			if (text === PARAGRAPH) {
				p = new AscWord.Paragraph(note, false);
				p.SetPr(first.Pr.Copy());
				note.AddToContent(note.Content.length, p);
				continue;
			}
			const run = new ParaRun(p, false);
			run.AddText(text);
			p.AddToContent(p.Content.length - 1, run);
			if (look) paint(run, look);
		}
		return true;
	};

	/**
	 * כמה שינויים כפעולה אחת, ש־Ctrl+Z מבטל כולה. לפי סדר החיבור: הם מבוצעים מהסוף להתחלה, וכך המקומות נשארים נכונים
	 * @param {any[]} edits id, from, to, ומהם: text – הטקסט החדש, look – עיצוב, para – סגנון לפסקה, note – למערכת הערות, parts – קטעים מעוצבים.
	 *   ציוני הערות ותמונות שבין from ל־to נשארים, אלא אם objects: הם עצמם מה שמחליפים. around – טקסט שנוסף לפני מה שנמצא ואחריו, בלי לגעת בו.
	 *   last – הפסקה שבה נמצא to, כשהיא אחרת; drop – הפסקאות שמ־id ועד last יורדות
	 * @param {any[]} [fresh] מערכות חדשות להערות, כמו ב־addSystem. note שהוא מספר – המקום ברשימה הזו
	 * @returns {number} כמה בוצעו
	 */
	api['change'] = (edits, fresh) => {
		const doc = logic();
		if (!edits.length || !doc.CanEdit()) return 0;
		const back = api['cursor']()?.['head'];
		let done = 0;
		doc.StartAction(AscDFH.historydescription_Document_ReplaceAll);
		try {
			const made = (fresh || []).map(api.newSystem);
			for (let i = edits.length; i--; ) if (one(typeof edits[i]['note'] === 'number' ? { ...edits[i], 'note': made[edits[i]['note']] } : edits[i])) done++;
			doc.RemoveSelection();
		} finally {
			// הערה שירדה נשארת ברשימה השמורה עד הצעד הבא, ובתוך together אין צעד כזה
			doc.ClearListsCache();
			doc.Recalculate();
			doc.FinalizeAction();
		}
		if (fresh?.length) Asc.editor.GenerateStyles();
		if (back) api['place'](back);
		doc.UpdateInterface();
		return done;
	};

	/** כל השינויים ש־fn עושה, גם בכמה קריאות ל־change, הם פעולה אחת @param {() => void} fn */
	api['together'] = fn => {
		const doc = logic();
		if (!doc.CanEdit()) return;
		// בסוג הזה פעולה שבתוך פעולה לא פותחת צעד ביטול משלה (IsMultiplePointAction בעורך)
		doc.StartAction(AscDFH.historydescription_Document_InsertTextFromFile);
		try {
			fn();
		} finally {
			doc.FinalizeAction();
		}
	};

	/** גופן שאין בחיבור עוד לא נטען, ובלי זה הטקסט נמדד ומצויר בגופן אחר. נקרא לפני change. גופן שלא מגיע לא עוצר את השינוי @param {string[]} names */
	api['loadFonts'] = names =>
		new Promise(done => {
			setTimeout(done, 4000);
			AscCommon.g_font_loader.LoadFonts(names.filter(Boolean), done);
		});

	/** במעקב שינויים מה שנמחק נשאר במסמך, ולכן אי אפשר להעביר טקסט ממקום למקום */
	api['tracking'] = () => logic().IsTrackRevisions();

	/** הטקסט המסומן, אם הוא בתוך פסקה אחת */
	api['picked'] = () => {
		const c = api['cursor'](),
			at = c && api.resolve(c['anchor']);
		if (!at || c['anchor']['id'] !== c['head']['id']) return '';
		const [a, z] = [at.unit, api.resolve(c['head']).unit].sort((x, y) => x - y);
		return readText(at.p, at.inNote, null, [], 0).slice(a, z);
	};

	/** סימון של תוצאות החיפוש על הדף */
	api['highlight'] = hits => {
		const doc = logic(),
			engine = doc.SearchEngine;
		doc.ClearSearch();
		Asc.editor.asc_selectSearchingResults(!!hits.length);
		if (!hits.length) return;
		const posOf = x => {
			const pos = x.p.Get_PosByElement(x.run);
			pos?.Add(x.index);
			return pos;
		};
		for (const h of hits) {
			const a = resolve({ 'id': h['id'], 'unit': h['from'] }),
				b = resolve({ 'id': h['last'] || h['id'], 'unit': h['to'] });
			if (!a || !b || a.p !== b.p) continue;
			const items = itemsIn(a.p, a.unit, b.unit, a.inNote);
			if (!items.length) continue;
			const from = posOf({ p: a.p, run: items[0].run, index: items[0].i }),
				last = items[items.length - 1],
				to = posOf({ p: a.p, run: last.run, index: last.i + 1 });
			if (from && to) a.p.AddSearchResult(engine.Add(a.p), from, to, a.inNote ? search_Footnote : search_Common);
		}
		doc.DrawingDocument.ClearCachePages();
		doc.DrawingDocument.FirePaint();
	};
})(window);
