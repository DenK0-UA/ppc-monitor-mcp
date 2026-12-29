"use strict";
const num=n=>Number.isFinite(n)?n.toLocaleString("uk-UA",{maximumFractionDigits:2}):"—";
function summary(r){
 const a=r.shopping?.attribution,s=r.shopping?.summary,t=r.trend,c=r.catalog;
 const lines=["# "+r.name[0].toUpperCase()+r.name.slice(1)+" · "+r.date,"",
   r.errors.length?"**Неповний збір.** Перевірити "+r.errors.map(e=>e.tool).join(", "):"Збір даних завершено без помилок.",""];
 if(t)lines.push("Період "+t.range.startDate+" — "+t.range.endDate+". Порівняння з попередніми сімома днями.","");
 if(a&&s)lines.push("## Реклама","","| Показник | Значення |","|---|---:|",
  "| Витрати за товарними взаємодіями Ads | "+num(s.cost)+" "+s.currency+" |",
  "| Витрати за даними GA4 | "+num(a.advertiserAdCost)+" "+s.currency+" |",
  "| Кліки GA4 | "+num(a.advertiserAdClicks)+" |",
  "| Покупки за атрибуцією GA4 | "+num(a["keyEvents:purchase"])+" |",
  "| Дохід за атрибуцією GA4 | "+num(a.totalRevenue)+" "+s.currency+" |",
  "| ROAS за атрибуцією GA4 | "+num(a.roas==null?null:a.roas*100)+"% |","",
  "Дробова кількість покупок відображає частки атрибуції. Товарний дохід у рекламних сеансах GA4 рахується окремо.","",
  "Зіставлено з Merchant "+s.matchedAds+" із "+s.ads+" ID Ads та "+s.matchedGA4+" із "+s.ga4+" ID GA4.","");
 if(c)lines.push("## Merchant Center · Shopping UA","",
  "Записів "+num(c.count)+", схвалено "+num(c.byStatus.approved||0)+", обмежено "+num(c.byStatus.limited||0)+", відхилено "+num(c.byStatus.disapproved||0)+", на розгляді "+num(c.byStatus.pending||0)+", без статусу "+num(c.byStatus.unknown||0)+".",
  r.changes?.baseline?"Змінено записів від "+r.changes.baseline+" — "+r.changes.count+".":r.changes?.saved?"Збережено перший знімок. Попередніх даних ще немає.":"Знімок недоступний.","");
 if(t)lines.push("## GA4 · усі канали","","| Метрика | Зараз | Раніше | Зміна |","|---|---:|---:|---:|",
  ...Object.entries(t.changes).map(([k,v])=>"| "+k+" | "+num(v.current)+" | "+num(v.previous)+" | "+(v.pct==null?"—":num(v.pct)+"%")+" |"),"",
  "Зміни від 30% або поява значень після нуля — "+(t.flags.join(", ")||"немає")+".");
 if(r.tracking)lines.push("","Відсутні події — "+(r.tracking.missing.join(", ")||"немає")+". Можливі дублікати транзакцій — "+r.tracking.possibleDuplicates+".");
 return lines.join("\n")+"\n";
}
module.exports={summary};
