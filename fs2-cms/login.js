const form = document.querySelector("form");
form.onsubmit = async event => {
  event.preventDefault();
  const password = form.querySelector("input");
  if (!password.value) {
    password.focus();
    return ui.toast("Enter your password.", {kind:"error"});
  }
  const button = form.querySelector("button");
  button.disabled = true;
  try {
    const response = await fetch("/frozenserver2/_admin/api/login", {
      method:"POST", headers:{"X-Admin":"1"}, body:password.value
    });
    if (response.ok) ui.reload("Signed in.");
    else {
      password.select();
      ui.toast((await response.json()).errors[0], {kind:"error"});
    }
  } catch {
    ui.toast("Could not connect. Try again.", {kind:"error"});
  } finally { button.disabled = false; }
};
