// Reviewed against the six-page PDF; draft only. No automatic writes or teacher creation.
export const supplementaryTemplate=[
 ...[1,2,3,4].map(day=>({name:'KAMALESWARY A/P SOCKALINGAM',day,start:710,end:770,count:2,subject:'BT',classLabel:[1,3].includes(day)?'1A–1F':'1G–1L'})),
 {name:'KU NUHA BINTI TUAN ISMAIL',day:2,start:680,end:770,count:3,subject:'BA',classLabel:'2KAA'},
 {name:'KU NUHA BINTI TUAN ISMAIL',day:4,start:710,end:770,count:2,subject:'BA',classLabel:'2KAA'},
 ...[1,2,3,4].map(day=>({name:'NIZAM BIN ABDUL HAMID',day,start:[1,3].includes(day)?680:710,end:770,count:[1,3].includes(day)?3:2,subject:'KKQ',classLabel:[1,3].includes(day)?'2KAA':'1KAA'})),
 ...[1,3].map(day=>({name:'RAIHAH BINTI IBRAHIM',day,start:680,end:770,count:3,subject:'BA',classLabel:'1KAA'})),
 ...[1,2,3,4].map(day=>({name:'ROSMAWATI BINTI ABDUL RASIT',day,start:710,end:770,count:2,subject:'BJ',classLabel:[1,3].includes(day)?'T1':'T2'})),
 ...[2,4].map(day=>({name:'ROSMAWATI BINTI ABDUL RASIT',day,start:770,end:830,count:2,subject:'BJ',classLabel:'T3'})),
 ...[1,2,3,4].map(day=>({name:'GURU X',day,start:710,end:770,count:2,subject:'BC',classLabel:day===1?'1A–1D':day===3?'1I–1L':'1E–1H'})),
 {name:'GURU X',day:5,start:720,end:780,count:2,subject:'BC',classLabel:'1A–1D'},
 {name:'GURU X',day:5,start:780,end:840,count:2,subject:'BC',classLabel:'1I–1L'}
];
