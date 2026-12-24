export type PickItem = {
  label: string;
  detail?: string;
  run: () => void;
};

/** Subsequence match with bonus for consecutive characters. */
function score(text: string, query: string): number {
  const lower = text.toLowerCase();
  const q = query.toLowerCase();
  let ti = 0;
  let points = 0;
  let streak = 0;
  for (const ch of q) {
    const found = lower.indexOf(ch, ti);
    if (found < 0) return -1;
    streak = found === ti ? streak + 1 : 0;
    points += streak * 2 + (found === 0 ? 4 : 0);
    ti = found + 1;
  }
  return points - (lower.length - q.length) * 0.01;
}

function filter(items: PickItem[], query: string): PickItem[] {
  if (!query.trim()) return items;
  return items
    .map((item) => ({
      item,
      s: score(`${item.label} ${item.detail ?? ""}`, query.trim()),
    }))
    .filter((r) => r.s >= 0)
    .sort((a, b) => b.s - a.s)
    .map((r) => r.item);
}

function overlay(): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "overlay";
  return el;
}

/**
 * Show a searchable list. Returns the picked item, or null when cancelled.
 */
export function quickPick(
  placeholder: string,
  items: PickItem[] | (() => PickItem[] | Promise<PickItem[]>),
  emptyText = "Ничего не найдено",
): Promise<PickItem | null> {
  return new Promise((resolve) => {
    const host = overlay();
    const box = document.createElement("div");
    box.className = "picker";
    const input = document.createElement("input");
    input.className = "picker-input";
    input.placeholder = placeholder;
    input.spellcheck = false;
    const list = document.createElement("div");
    list.className = "picker-list";
    box.append(input, list);
    host.append(box);
    document.body.append(host);

    let all: PickItem[] = [];
    let shown: PickItem[] = [];
    let selected = 0;
    let closed = false;

    function close(value: PickItem | null) {
      if (closed) return;
      closed = true;
      host.remove();
      resolve(value);
    }

    function render() {
      shown = filter(all, input.value).slice(0, 100);
      selected = Math.min(selected, Math.max(0, shown.length - 1));
      list.replaceChildren();
      if (!shown.length) {
        const empty = document.createElement("div");
        empty.className = "picker-empty";
        empty.textContent = all.length ? emptyText : "Загрузка…";
        list.append(empty);
        return;
      }
      shown.forEach((item, index) => {
        const row = document.createElement("div");
        row.className = `picker-row${index === selected ? " selected" : ""}`;
        const label = document.createElement("span");
        label.className = "picker-label";
        label.textContent = item.label;
        row.append(label);
        if (item.detail) {
          const detail = document.createElement("span");
          detail.className = "picker-detail";
          detail.textContent = item.detail;
          row.append(detail);
        }
        row.addEventListener("mousedown", (e) => {
          e.preventDefault();
          close(item);
        });
        row.addEventListener("mousemove", () => {
          if (selected !== index) {
            selected = index;
            render();
          }
        });
        list.append(row);
      });
      list.querySelector(".picker-row.selected")?.scrollIntoView({
        block: "nearest",
      });
    }

    input.addEventListener("input", () => {
      selected = 0;
      render();
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        selected = Math.min(selected + 1, shown.length - 1);
        render();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        selected = Math.max(selected - 1, 0);
        render();
      } else if (e.key === "Enter") {
        e.preventDefault();
        const item = shown[selected];
        if (item) close(item);
      } else if (e.key === "Escape") {
        e.preventDefault();
        close(null);
      }
      e.stopPropagation();
    });

    host.addEventListener("mousedown", (e) => {
      if (e.target === host) close(null);
    });

    render();
    input.focus();

    void Promise.resolve(typeof items === "function" ? items() : items).then(
      (loaded) => {
        if (closed) return;
        all = loaded;
        render();
      },
    );
  });
}

/** A single-line text prompt. */
export function promptText(
  title: string,
  placeholder: string,
  initial = "",
): Promise<string | null> {
  return new Promise((resolve) => {
    const host = overlay();
    const box = document.createElement("div");
    box.className = "picker";
    const label = document.createElement("div");
    label.className = "picker-title";
    label.textContent = title;
    const input = document.createElement("input");
    input.className = "picker-input";
    input.placeholder = placeholder;
    input.value = initial;
    input.spellcheck = false;
    box.append(label, input);
    host.append(box);
    document.body.append(host);
    input.focus();
    input.select();

    let closed = false;
    function close(value: string | null) {
      if (closed) return;
      closed = true;
      host.remove();
      resolve(value);
    }

    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        close(input.value);
      } else if (e.key === "Escape") {
        e.preventDefault();
        close(null);
      }
    });
    host.addEventListener("mousedown", (e) => {
      if (e.target === host) close(null);
    });
  });
}
