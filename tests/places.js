// רץ בתוך החלונית: האם כל אות מצוירת מתאימה לאותה אות בטקסט, חוזרת לאותו מקום בעורך, ושום אות לא חסרה בסוף פסקה
module.exports = () => {
  const { cursor: C, book, result } = RoshemPane
  result.pages.forEach((_, i) => result.draw?.(i))
  let chars = 0, wrong = 0, seen = new Map(), sample = null
  for (const e of document.querySelectorAll('#pages .flow-piece, #pages td [data-bid]')) {
    if (e.querySelector('td')) continue
    const [host, id] = C.hostOf(e), node = book.byId.get(id)?.node
    if (!node) continue
    let flat = ''; node.forEach(n => (flat += n.isText ? n.text : n.type.name === 'hard_break' ? '\n' : n.type.name === 'index_entry' ? '' : '\ufffc'))
    for (const [n, at] of C.align(host, id)) at.forEach((x, k) => {
      chars++
      const c = n.nodeType === 1 ? '\ufffc' : n.data[k]
      if (flat[x] !== c && !(/\s/.test(c) && /\s/.test(flat[x]))) { wrong++; sample ||= [id, x, c, flat.slice(x - 5, x + 5), n.parentElement.outerHTML.slice(0, 200)] }
      else { const u = C.toEditor({ id, index: x }), b = u && C.spot(u); 
          // המספר שבראש פסקה ממוספרת שייך לתחילת הטקסט שלה
          const label = b && x < b.index && u.unit === 0
          // בגבול של הערה פנימית המקום אחד, ושייך למה שלפניו
          const edge = b && (id.includes('~') ? x === 0 : b.id.startsWith(id + '~') || flat[x] === '\ufffc')
          if (!b || ((b.id !== id || (b.index !== x && !label)) && !edge)) { wrong++; sample ||= ['back', id, x, u, b] } }
      seen.set(id, Math.max(seen.get(id) || 0, x + 1))
    })
  }
  let short = 0
  for (const [id, top] of seen) { const f = book.byId.get(id).node; let t = ''; f.forEach(n => (t += n.isText ? n.text : n.type.name === 'hard_break' ? '\n' : n.type.name === 'index_entry' ? '' : '\ufffc')); t = t.trimEnd(); if (top < t.length) short++ }
  return { engine: result.engine, why: result.fallback, pages: result.pages.length, chars, wrong, short, all: book.doc.textContent.length, sample }
}
