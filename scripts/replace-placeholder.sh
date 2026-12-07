#!/bin/sh
# Replaces a value the static files were built with (the URL, or a branding placeholder) by the value
# the container runs with.
# Both values are used as plain text. They come from the environment and may contain characters that
# are special to sed (| & \ and, with GNU sed, flags such as "e" that run commands), so they are
# escaped for the pattern and for the replacement before they reach sed.
#
#   replace-placeholder.sh FROM TO            both values are required
#   replace-placeholder.sh FROM TO --strict   for values that land inside quoted strings of the built
#                                             files (branding): TO may be empty, and must not contain
#                                             characters that would end such a string
FROM=$1
TO=$2
MODE=$3

if [ -z "${FROM}" ] || { [ -z "${TO}" ] && [ "${MODE}" != "--strict" ]; }; then
    echo "replace-placeholder.sh: both values are required, nothing replaced."
    exit 0
fi

if [ "${MODE}" = "--strict" ]; then
    # The value is written into JavaScript strings, JSON and HTML as it is.
    case "${TO}" in
        *[\"\'\\\`\$\<\>]*)
            echo "replace-placeholder.sh: the value for ${FROM} must not contain \" ' \\ \` \$ < or >." >&2
            exit 1
            ;;
    esac
    # A line break is refused further down, for both modes.
    if printf '%s' "${TO}" | LC_ALL=C grep -q '[[:cntrl:]]'; then
        echo "replace-placeholder.sh: the value for ${FROM} must not contain control characters." >&2
        exit 1
    fi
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
