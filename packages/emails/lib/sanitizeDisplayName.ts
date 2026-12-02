const LINE_TERMINATOR = /[\n\r\u2028\u2029]/;

/**
 * Splits `Name <address>` at the first whitespace that is followed by "<". Same result as the former
 * `/^(.*?)\s<(.*)>$/`, but found in one pass: the pattern tried every " <" as split point and re-scanned the
 * rest each time, which made a name like " <" x N + line break quadratic.
 */
const splitNameAndAddress = (nameAndEmail: string): [string, string] | null => {
  if (!nameAndEmail.endsWith(">")) return null;

  let lastLineTerminator = -1;
  for (let i = nameAndEmail.length - 1; i >= 0; i--) {
    if (LINE_TERMINATOR.test(nameAndEmail[i])) {
      lastLineTerminator = i;
      break;
    }
  }

  const isSplitPoint = (i: number) => /\s/.test(nameAndEmail[i]) && nameAndEmail[i + 1] === "<";

  let splitAt = -1;
  if (lastLineTerminator === -1) {
    for (let i = 0; i < nameAndEmail.length - 1; i++) {
      if (isSplitPoint(i)) {
        splitAt = i;
        break;
      }
    }
  } else if (
    // Neither part may contain a line break; the only place one can sit is the separator itself.
    isSplitPoint(lastLineTerminator) &&
    !LINE_TERMINATOR.test(nameAndEmail.slice(0, lastLineTerminator))
  ) {
    // Any earlier split point would leave the line break inside the address part.
    splitAt = lastLineTerminator;
  }

  if (splitAt === -1) return null;
  return [nameAndEmail.slice(0, splitAt), nameAndEmail.slice(splitAt + 2, -1)];
};

export const sanitizeDisplayName = (nameAndEmail: string) => {
  const parts = splitNameAndAddress(nameAndEmail);

  if (parts) {
    const sanitizedName = sanitize(parts[0]);
    return `${sanitizedName} <${parts[1]}>`;
  }

  return nameAndEmail;
};

const sanitize = (name: string) => {
  const charsToReplace = /[;,"<>():]/g;

  return name.replace(charsToReplace, " ").replace(/\s+/g, " ");
};
