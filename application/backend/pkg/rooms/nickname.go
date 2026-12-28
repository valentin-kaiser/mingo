package rooms

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

// normalizeNickname trims the name, collapses runs of spaces and rejects
// names with characters other than letters, digits, space, dot, dash and underscore.
func normalizeNickname(raw string, maxRunes int) (string, error) {
	name := strings.Join(strings.Fields(raw), " ")
	count := utf8.RuneCountInString(name)
	if count == 0 || count > maxRunes {
		return "", ErrNicknameInvalid
	}
	for _, r := range name {
		if !unicode.IsLetter(r) && !unicode.IsDigit(r) && r != ' ' && r != '.' && r != '-' && r != '_' {
			return "", ErrNicknameInvalid
		}
	}
	return name, nil
}
