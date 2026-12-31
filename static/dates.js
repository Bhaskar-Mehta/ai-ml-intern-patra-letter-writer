/* AD to BS (Bikram Sambat) dates.
   Month lengths were checked day by day against three calendar libraries
   (nepali-datetime, bikram-sambat, nepali-date-converter). They all agree up
   to the end of BS 2086 (13 April 2030), so conversion stops there. */
const PatraDates = (() => {
  const START = Date.UTC(2019, 3, 14); // 1 Baishakh 2076
  const FIRST_YEAR = 2076;
  const MONTHS = [
    [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
    [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
    [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
    [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
    [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
    [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
    [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
    [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
    [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
    [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30],
    [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  ];
  const BS_EN = ["Baishakh", "Jestha", "Ashadh", "Shrawan", "Bhadra", "Ashwin", "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra"];
  const AD_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const AD_NE = ["जनवरी", "फेब्रुअरी", "मार्च", "अप्रिल", "मे", "जुन", "जुलाई", "अगस्ट", "सेप्टेम्बर", "अक्टोबर", "नोभेम्बर", "डिसेम्बर"];

  const ne = (v) => String(v).replace(/\d/g, (d) => "०१२३४५६७८९"[d]);
  const pad = (n) => String(n).padStart(2, "0");

  function toBS(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    let left = Math.round((Date.UTC(y, m - 1, d) - START) / 86400000);
    if (!(left >= 0)) return null;
    for (let i = 0; i < MONTHS.length; i++) {
      for (let k = 0; k < 12; k++) {
        if (left < MONTHS[i][k]) return { year: FIRST_YEAR + i, month: k + 1, day: left + 1 };
        left -= MONTHS[i][k];
      }
    }
    return null;
  }

  /* The text printed on the letter. Returns "" if BS is not known. */
  function format(iso, calendar, language) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
    if (calendar === "BS") {
      const b = toBS(iso);
      if (!b) return "";
      return language === "Nepali"
        ? `मिति: ${ne(`${b.year}/${pad(b.month)}/${pad(b.day)}`)}`
        : `${b.day} ${BS_EN[b.month - 1]} ${b.year} B.S.`;
    }
    const [y, m, d] = iso.split("-").map(Number);
    return language === "Nepali" ? `मिति: ${ne(d)} ${AD_NE[m - 1]} ${ne(y)}` : `${d} ${AD_EN[m - 1]} ${y}`;
  }

  return { toBS, format };
})();
if (typeof module !== "undefined") module.exports = PatraDates;
