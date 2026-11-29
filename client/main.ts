// Progressive enhancement: show/hide password toggle (forms work without JS).
function initPasswordToggles(root: ParentNode = document): void {
  for (const button of root.querySelectorAll<HTMLButtonElement>(
    "button[data-password-toggle]",
  )) {
    const input = document.getElementById(
      button.dataset.passwordToggle ?? "",
    );
    if (!(input instanceof HTMLInputElement)) continue;
    button.hidden = false;
    button.addEventListener("click", () => {
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      button.setAttribute("aria-pressed", String(show));
      button.setAttribute("aria-label", show ? "Hide password" : "Show password");
      button.textContent = show ? "Hide" : "Show";
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => initPasswordToggles());
} else {
  initPasswordToggles();
}
