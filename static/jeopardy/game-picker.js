class GamePicker extends HTMLElement {
  #choices = [];
  #selected = -1;
  #active = -1;
  #search = "";
  #searchAt = 0;
  #trigger;
  #display;
  #popup;
  #open = false;

  connectedCallback() {
    if (this.#trigger) return;
    const labelId = this.getAttribute("label-id");
    const popupId = this.id + "-options";
    const displayId = this.id + "-value";

    this.#trigger = document.createElement("button");
    this.#trigger.type = "button";
    this.#trigger.className = "game-picker-trigger";
    this.#trigger.setAttribute("role", "combobox");
    this.#trigger.setAttribute("aria-haspopup", "listbox");
    this.#trigger.setAttribute("aria-expanded", "false");
    this.#trigger.setAttribute("aria-controls", popupId);
    this.#trigger.setAttribute("aria-labelledby", labelId);

    this.#display = document.createElement("span");
    this.#display.id = displayId;
    this.#trigger.setAttribute("aria-describedby", displayId);
    this.#trigger.append(this.#display);

    this.#popup = document.createElement("div");
    this.#popup.id = popupId;
    this.#popup.className = "game-picker-list";
    this.#popup.setAttribute("role", "listbox");
    this.#popup.setAttribute("aria-labelledby", labelId);
    if (this.#popup.showPopover) this.#popup.setAttribute("popover", "manual");
    this.#popup.hidden = true;
    this.append(this.#trigger, this.#popup);

    this.#trigger.addEventListener("click", () => this.#open ? this.close() : this.#show());
    this.#trigger.addEventListener("keydown", this.#onKey);
    this.#trigger.addEventListener("blur", () => this.close());
    this.#popup.addEventListener("pointerdown", (event) => {
      if (event.target.closest("[role=option]")) event.preventDefault();
    });
    this.#popup.addEventListener("click", (event) => {
      const choice = event.target.closest("[role=option]");
      if (choice) this.#commit(Number(choice.dataset.index));
    });
  }

  disconnectedCallback() {
    this.close();
  }

  setOptions(entries) {
    const current = this.value;
    this.close();
    this.#choices = entries.map(([value, label]) => [String(value), label]);
    this.#popup.replaceChildren(...this.#choices.map(([, label], index) => {
      const option = document.createElement("div");
      option.id = this.#popup.id + "-" + index;
      option.setAttribute("role", "option");
      option.dataset.index = index;
      option.textContent = label;
      return option;
    }));
    this.#trigger.disabled = !this.#choices.length;
    this.value = this.#choices.some(([value]) => value === current) ? current : this.#choices[0]?.[0];
  }

  get value() {
    return this.#choices[this.#selected]?.[0] ?? "";
  }

  set value(value) {
    this.#selected = this.#choices.findIndex(([id]) => id === String(value));
    this.#display.textContent = this.#choices[this.#selected]?.[1] ?? "Choose an option";
    Array.from(this.#popup.children).forEach((option, index) => {
      option.setAttribute("aria-selected", String(index === this.#selected));
    });
  }

  #show(index = Math.max(0, this.#selected)) {
    if (!this.#choices.length || this.#open) return;
    this.#open = true;
    this.#trigger.setAttribute("aria-expanded", "true");
    this.#popup.hidden = false;
    this.#popup.showPopover?.();
    this.#place();
    this.#highlight(index);
    document.addEventListener("pointerdown", this.#outside, true);
    window.addEventListener("scroll", this.#onScroll, true);
    window.addEventListener("resize", this.#place);
  }

  close() {
    if (!this.#open) return;
    this.#open = false;
    this.#search = "";
    this.#trigger.setAttribute("aria-expanded", "false");
    this.#trigger.removeAttribute("aria-activedescendant");
    if (this.#popup.hidePopover && this.#popup.matches(":popover-open")) this.#popup.hidePopover();
    this.#popup.hidden = true;
    document.removeEventListener("pointerdown", this.#outside, true);
    window.removeEventListener("scroll", this.#onScroll, true);
    window.removeEventListener("resize", this.#place);
  }

  #place = () => {
    const bounds = this.#trigger.getBoundingClientRect();
    const gap = 6;
    const margin = 10;
    const below = window.innerHeight - bounds.bottom - gap - margin;
    const above = bounds.top - gap - margin;
    const openUp = below < 190 && above > below;
    const height = Math.max(0, Math.min(256, openUp ? above : below));
    const width = Math.min(bounds.width, window.innerWidth - margin * 2);
    const left = Math.max(margin, Math.min(bounds.left, window.innerWidth - width - margin));
    Object.assign(this.#popup.style, {
      width: width + "px", maxHeight: height + "px", left: left + "px",
      top: openUp ? "auto" : (bounds.bottom + gap) + "px",
      bottom: openUp ? (window.innerHeight - bounds.top + gap) + "px" : "auto",
    });
  };

  #outside = (event) => {
    if (!this.contains(event.target)) this.close();
  };

  #onScroll = (event) => {
    if (event.target !== this.#popup) this.#place();
  };

  #highlight(index) {
    this.#active = Math.max(0, Math.min(index, this.#choices.length - 1));
    const option = this.#popup.children[this.#active];
    for (const row of this.#popup.children) row.classList.toggle("active", row === option);
    this.#trigger.setAttribute("aria-activedescendant", option.id);
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < this.#popup.scrollTop) this.#popup.scrollTop = top;
    if (bottom > this.#popup.scrollTop + this.#popup.clientHeight) {
      this.#popup.scrollTop = bottom - this.#popup.clientHeight;
    }
  }

  #commit(index) {
    const previous = this.value;
    this.value = this.#choices[index][0];
    this.close();
    if (this.value !== previous) this.dispatchEvent(new Event("change", { bubbles: true }));
  }

  #onKey = (event) => {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        if (this.#open) this.#highlight(this.#active + (event.key === "ArrowDown" ? 1 : -1));
        else this.#show();
        return;
      case "Home":
      case "End": {
        event.preventDefault();
        const edge = event.key === "Home" ? 0 : this.#choices.length - 1;
        if (this.#open) this.#highlight(edge);
        else this.#show(edge);
        return;
      }
      case "Enter":
      case " ":
        event.preventDefault();
        if (this.#open) this.#commit(this.#active);
        else this.#show();
        return;
      case "Escape":
        if (!this.#open) return;
        event.preventDefault();
        event.stopPropagation();
        this.close();
        return;
      case "Tab":
        if (this.#open) this.#commit(this.#active);
        return;
    }
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const now = Date.now();
    this.#search = (now - this.#searchAt > 650 ? "" : this.#search) + event.key.toLowerCase();
    this.#searchAt = now;
    const index = this.#choices.findIndex(([, label]) => label.toLowerCase().startsWith(this.#search));
    if (index < 0) return;
    if (this.#open) this.#highlight(index);
    else this.#show(index);
  };
}

customElements.define("game-picker", GamePicker);
