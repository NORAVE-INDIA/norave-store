package account

import "strings"

// DeviceName turns a browser's own description into a short name for the account page and Mission Control, such
// as "iPhone, Safari". The browser string itself is never kept.
func DeviceName(ua string) string {
	u := strings.ToLower(ua)
	device := "Computer"
	switch {
	case strings.Contains(u, "iphone"):
		device = "iPhone"
	case strings.Contains(u, "ipad"):
		device = "iPad"
	case strings.Contains(u, "android") && strings.Contains(u, "mobile"):
		device = "Android phone"
	case strings.Contains(u, "android"):
		device = "Android tablet"
	case strings.Contains(u, "cros"):
		device = "Chromebook"
	case strings.Contains(u, "macintosh") || strings.Contains(u, "mac os x"):
		device = "Mac"
	case strings.Contains(u, "windows"):
		device = "Windows computer"
	case strings.Contains(u, "linux"):
		device = "Linux computer"
	}
	browser := ""
	switch {
	case strings.Contains(u, "instagram"):
		browser = "Instagram"
	case strings.Contains(u, "fban") || strings.Contains(u, "fbav"):
		browser = "Facebook"
	case strings.Contains(u, "edg/") || strings.Contains(u, "edga/") || strings.Contains(u, "edgios/"):
		browser = "Edge"
	case strings.Contains(u, "samsungbrowser"):
		browser = "Samsung Internet"
	case strings.Contains(u, "opr/") || strings.Contains(u, "opera"):
		browser = "Opera"
	case strings.Contains(u, "firefox") || strings.Contains(u, "fxios"):
		browser = "Firefox"
	case strings.Contains(u, "chrome") || strings.Contains(u, "crios"):
		browser = "Chrome"
	case strings.Contains(u, "safari"):
		browser = "Safari"
	}
	if browser == "" {
		return device
	}
	return device + ", " + browser
}
