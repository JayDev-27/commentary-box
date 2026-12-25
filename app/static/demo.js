// Sample lines for /?demo=1, so the page can be designed without a key or a camera.
export function demoCues(target) {
  const lines = {
    start: 'और खिलाड़ी मैदान पर! पूरा स्टेडियम खड़ा है!',
    rep_1: 'खाता खुल गया! क्या शुरुआत है!',
    [`rep_${Math.floor(target / 2)}`]: 'आधा सफर पूरा! भीड़ झूम रही है!',
    [`rep_${Math.floor(target * 3 / 4)}`]: 'पैर जल रहे हैं, लेकिन हौसला बुलंद है!',
    [`rep_${target - 1}`]: 'बस एक और! सांसें थम गई हैं!',
    [`rep_${target}`]: 'और ये लगा छक्का! सेट पूरा!',
  };
  return Object.entries(lines).map(([id, text]) => ({ id, text }));
}
