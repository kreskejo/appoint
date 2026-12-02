#!/bin/sh
# Replaces the URL the static files were built with by the URL the container runs under.
# Both values are used as plain text. They come from the environment and may contain characters that
# are special to sed (| & \ and, with GNU sed, flags such as "e" that run commands), so they are
# escaped for the pattern and for the replacement before they reach sed.
FROM=$1
TO=$2

if [ -z "${FROM}" ] || [ -z "${TO}" ]; then
    echo "replace-placeholder.sh: both values are required, nothing replaced."
    exit 0
fi

if [ "${FROM}" = "${TO}" ]; then
    echo "Nothing to replace, the value is already set to ${TO}."
    exit 0
fi

case "${FROM}${TO}" in
    *"
"*)
        echo "replace-placeholder.sh: values must not contain line breaks." >&2
        exit 1
        ;;
esac

echo "Replacing all statically built instances of $FROM with $TO."

# Basic regular expression: escape . [ ] * ^ $ \ and the delimiter |
FROM_PATTERN=$(printf '%s' "$FROM" | sed -e 's/[][\\.*^$|]/\\&/g')
# Replacement: escape \ & and the delimiter |
TO_REPLACEMENT=$(printf '%s' "$TO" | sed -e 's/[\\&|]/\\&/g')

grep -r -l -F -- "${FROM}" apps/web/.next/ apps/web/public/ | while IFS= read -r file; do
    sed -i -e "s|${FROM_PATTERN}|${TO_REPLACEMENT}|g" "$file"
done
