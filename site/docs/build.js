{
const S=[
 ['Arrival','Curtain lifts; camera drops onto the hill. One workstation floats.','linear-gradient(#4f9fdc,#dcefff)','day'],
 ['The name','Token + forecast, explained.','linear-gradient(#4f9fdc,#dcefff)','day'],
 ['The models','Hot-air balloons rise; precision shrinks them.','linear-gradient(#4f9fdc,#dcefff)','day · balloons'],
 ['Clear','A small balloon tethered to the box.','linear-gradient(#4f9fdc,#dcefff)','day · balloon .5'],
 ['Cloudy','The balloon grows; light rain.','linear-gradient(#8a9fb2,#d5dde4)','overcast · balloon .95'],
 ['Storm','Huge balloon, rain and lightning.','linear-gradient(#252e38,#56616c)','storm · balloon 1.5'],
 ['Inside the box','Workstation opens; slow pulses.','linear-gradient(#2b2f5c,#f29a6b)','dusk · exW'],
 ['Inside the card','Card replaces it and opens; fast pulses.','linear-gradient(#2b2f5c,#f29a6b)','dusk · exG'],
 ['Token rain','Words fall. 8 vs 80 tok/s demo.','linear-gradient(#04060a,#122016)','night · tokens'],
 ['Forecast','The configurator.','linear-gradient(#04060a,#122016)','night'],
 ['Compare','Card and box side by side.','linear-gradient(#04060a,#122016)','night · both'],
 ['Community','Dithered sky ledger.','linear-gradient(#2f5fd0,#f3f6fd)','solid'],
 ['Dawn','Sunrise and the closing call.','linear-gradient(#5aa6e0,#ffe8c4)','dawn']];
document.getElementById('tl').innerHTML=S.map(([t,d,g,k],i)=>`<article class="tl"><i style="background:${g}"><span>${String(i).padStart(2,'0')}</span></i><div><b>${t}</b><p>${d}</p><small>${k}</small></div></article>`).join('');
}
