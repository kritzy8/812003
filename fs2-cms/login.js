const form = document.querySelector("form");
form.onsubmit = async event => {
  event.preventDefault();
  const error = form.querySelector("p");
  const button = form.querySelector("button");
  button.disabled = true;
  try {
    const response = await fetch("/frozenserver2/_admin/api/login", {
      method:"POST", headers:{"X-Admin":"1"}, body:form.querySelector("input").value
    });
    if (response.ok) location.reload();
    else error.textContent = (await response.json()).errors[0];
  } catch {
    error.textContent = "Could not connect. Try again.";
  } finally { button.disabled = false; }
};
