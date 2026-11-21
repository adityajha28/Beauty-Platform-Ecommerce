export function createCsv(columns, rows) {
  const cell = (value, text = false) => {
    let content = value === null || value === undefined ? '' : String(value);
    // Keep phone numbers/pincodes as text, and prevent Excel formula execution.
    if (content && (text || /^[\s\uFEFF]*[=+@-]/.test(content) || /^[\t\r\n]/.test(content))) content = "'" + content;
    return '"' + content.replace(/"/g, '""') + '"';
  };
  return '\uFEFF' + [columns.map((column) => cell(column.label)).join(','),
    ...rows.map((row) => columns.map((column) => cell(column.value(row), column.text)).join(','))].join('\r\n');
}

export function downloadCsv(filename, columns, rows) {
  const url = URL.createObjectURL(new Blob([createCsv(columns, rows)], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
