// Translate known inventory unit codes for presentation only. Preserve custom stored units.
const groups = [
 [['each','ea','piece','pieces','pc','pcs','قطعة','حبة'], 'قطعة', 'Each'],
 [['unit','units','وحدة'], 'وحدة', 'Unit'],
 [['set','sets','طقم'], 'طقم', 'Set'],
 [['box','boxes','علبة'], 'علبة', 'Box'],
 [['pack','packs','عبوة'], 'عبوة', 'Pack'],
 [['roll','rolls','لفة'], 'لفة', 'Roll'],
 [['pair','pairs','زوج'], 'زوج', 'Pair'],
 [['meter','metre','meters','metres','m','متر'], 'متر', 'Metre'],
 [['kg','kilogram','kilograms','كيلوغرام','كجم'], 'كيلوغرام', 'Kilogram'],
 [['l','liter','litre','liters','litres','لتر'], 'لتر', 'Litre'],
 [['m2','m²','square meter','متر مربع'], 'متر مربع', 'Square metre'],
 [['m3','m³','cubic meter','متر مكعب'], 'متر مكعب', 'Cubic metre'],
]
export function inventoryUnitLabel(unit, lang='ar') {
 const value=String(unit??'').trim()
 if(!value)return '—'
 const match=groups.find(([codes])=>codes.includes(value.toLowerCase()))
 return match ? match[lang==='ar'?1:2] : value
}
