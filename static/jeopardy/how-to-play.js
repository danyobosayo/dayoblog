function initHowToPlay(enabledRules) {
  const dialog = document.querySelector("#play-guide");
  const open = document.querySelector("#open-play-guide");
  const previous = dialog.querySelector("#guide-prev");
  const next = dialog.querySelector("#guide-next");
  const counter = dialog.querySelector("#guide-counter");
  const slides = [...dialog.querySelectorAll(".guide-slide")];
  let available = [];
  let step = 0;

  function showSlide(index) {
    step = Math.max(0, Math.min(index, available.length - 1));
    slides.forEach(slide => { slide.hidden = slide !== available[step]; });
    previous.disabled = step === 0;
    counter.textContent = (step + 1) + " / " + available.length;
    counter.setAttribute("aria-label", "Slide " + (step + 1) + " of " + available.length);
    next.textContent = step === available.length - 1 ? "Done" : "Next";
    if (previous.disabled && document.activeElement === previous) next.focus();
  }

  open.addEventListener("click", () => {
    const rules = enabledRules();
    available = slides.filter(slide => !slide.dataset.rule || rules[slide.dataset.rule]);
    showSlide(0);
    dialog.showModal();
  });
  dialog.querySelector("#guide-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => open.focus());
  previous.addEventListener("click", () => showSlide(step - 1));
  next.addEventListener("click", () => {
    if (step === available.length - 1) dialog.close();
    else showSlide(step + 1);
  });
  dialog.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    showSlide(step + (event.key === "ArrowRight" ? 1 : -1));
  });
}
