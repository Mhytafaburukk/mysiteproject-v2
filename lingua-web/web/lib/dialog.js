// Accessible replacement for React Native's Alert.alert(title, message, buttons).
export function showDialog(title, message = '', buttons) {
  const actions = Array.isArray(buttons) && buttons.length > 0 ? buttons : [{ text: 'OK' }];
  const dialog = document.createElement('dialog');
  dialog.className = 'lingua-dialog';
  dialog.setAttribute('aria-label', String(title || 'Lingua'));
  const heading = document.createElement('h2');
  heading.textContent = String(title || '');
  const body = document.createElement('p');
  body.textContent = String(message || '');
  const row = document.createElement('div');
  let chosen = actions.find((a) => a.style === 'cancel') || (actions.length === 1 ? actions[0] : null);
  actions.forEach((action) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = action.text || 'OK';
    if (action.style) button.dataset.kind = action.style;
    button.addEventListener('click', () => {
      chosen = action;
      dialog.close();
    });
    row.appendChild(button);
  });
  dialog.append(heading, body, row);
  dialog.addEventListener('close', () => {
    dialog.remove();
    chosen?.onPress?.();
  });
  document.body.appendChild(dialog);
  dialog.showModal();
}
