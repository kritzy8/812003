(() => {
  const label = document.getElementById("mapUpdated");
  const publicMap = document.body.dataset.page === "map";
  const format = new Intl.DateTimeFormat(publicMap ? "en-US" : "en-GB", {
    timeZone: "Asia/Bangkok", day: publicMap ? "2-digit" : "numeric", month: "short", year: "numeric",
    hour: publicMap ? "numeric" : "2-digit", minute: "2-digit", hourCycle: publicMap ? "h12" : "h23"
  });
  window.showMapTime = iso => {
    if (!iso) {
      label.hidden = true;
      label.textContent = "";
      return;
    }
    label.dateTime = iso;
    label.textContent = "Map updated " + format.format(new Date(iso)) + " (Bangkok)";
    label.hidden = false;
  };
  window.showMapTime(label.dateTime);
})();
