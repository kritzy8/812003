/* The public register and the CMS use the same legal-status rules. */
export const LAW_TYPES = {
  constitution: { label: "Constitution", plural: "Constitution", th: "รัฐธรรมนูญ" },
  organic: { label: "Organic act", plural: "Organic acts", th: "รัฐบัญญัติประกอบรัฐธรรมนูญ" },
  act: { label: "Act", plural: "Acts", th: "รัฐบัญญัติ" },
  code: { label: "Code", plural: "Codes", th: "ประมวลกฎหมาย" },
  "parliamentary-rules": { label: "Parliamentary rules", plural: "Parliamentary rules", th: "ข้อบังคับสภาประชาชน" },
  "presidential-order": { label: "Presidential order", plural: "Presidential orders", th: "คำสั่งประธานาธิบดี" },
  "executive-regulation": { label: "Executive regulation", plural: "Executive regulations", th: "ระเบียบฝ่ายบริหาร" },
  "state-law": { label: "Member-state law", plural: "Member-state laws", th: "กฎหมายระดับรัฐสมาชิก" },
  decree: { label: "Decree", plural: "Decrees", th: "รัฐกฤษฎีกา" },
  other: { label: "Other", plural: "Other legislation", th: "กฎหมายอื่น ๆ" },
};

export const LAW_STATUS = {
  draft: "Draft (private)",
  upcoming: "Upcoming",
  current: "In force",
  replaced: "Superseded",
  repealed: "Repealed",
  decree: "One-time decree",
};

// Under Constitution No. 2, legacy instruments retain their type within the
// corresponding legal hierarchy until an operative successor replaces them.
export const LAW_HIERARCHY = [
  { title: "Constitution", types: ["constitution"] },
  { title: "Federal legislation", types: ["organic", "act", "code", "parliamentary-rules", "other"] },
  { title: "Executive instruments", types: ["presidential-order", "executive-regulation", "decree"] },
  { title: "Member-state legislation", types: ["state-law"] },
];

export function registerDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}

// Older public exports expose an ID through the linked wiki article only.
export function lawIdentity(entry) {
  const id = entry.id || entry.wiki?.replace(/^law-/, "") || entry.file;
  const legacy = /^(.*)-(orig|am\d+|provisional)$/.exec(id || "");
  return {
    id,
    family: entry.family || legacy?.[1] || id,
    edition: entry.edition || 1,
    ver: entry.ver || legacy?.[2] || "",
    form: entry.form || "full",
  };
}

// A published instrument changes the status of another document only when
// it takes effect. Keep historical effects even after the instrument is superseded.
export function resolveLaws(entries, today = registerDate()) {
  const records = entries.map((entry) => {
    let status = entry.status || "draft";
    if (status === "upcoming" && entry.effective && entry.effective <= today) status = entry.type === "decree" ? "decree" : "current";
    if (["current", "decree"].includes(status) && entry.effective && entry.effective > today) status = "upcoming";
    return { ...entry, ...lawIdentity(entry), effectiveStatus: status };
  });
  const byId = new Map(records.map((record) => [record.id, record]));
  const operative = records.filter((record) => !["draft", "upcoming"].includes(record.effectiveStatus));
  operative.sort((a, b) => (a.effective || a.d || "").localeCompare(b.effective || b.d || ""));
  for (const source of operative) {
    if (source.endedOn && source.endedOn < (source.effective || source.d || "")) continue;
    for (const [field, status] of [["replaces", "replaced"], ["repeals", "repealed"]]) {
      for (const id of source[field] || []) {
        const target = byId.get(id);
        if (!target || target.effectiveStatus === "draft") continue;
        target.effectiveStatus = status;
        target.endedBy = source.id;
        target.endedOn = source.effective || source.d;
      }
    }
  }
  return records;
}

export function isSecondConstitution(law) {
  const { family, edition, form } = lawIdentity(law);
  return law.type === "constitution" && family === "const" && Number(edition) === 2 && form === "full";
}

// A private or pending Constitution, or a separate amendment, cannot activate
// the hierarchy. A later consolidated text of the same edition can sustain it.
export function usesFourTierRegister(records) {
  return records.some((law) => law.effectiveStatus === "current" && isSecondConstitution(law));
}

export const archivedLaw = (law) => ["replaced", "repealed", "decree"].includes(law.effectiveStatus);
