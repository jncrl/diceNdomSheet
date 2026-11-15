// Browser file helpers, kept out of components and out of the domain code.

/** Saves text as a file through the browser's download (on Android it lands in Downloads). */
export function downloadText(filename: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const readFileText = (file: File) => file.text();
