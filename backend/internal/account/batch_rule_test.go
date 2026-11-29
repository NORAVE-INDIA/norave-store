package account

import (
	"os"
	"strings"
	"testing"
)

// batchRule is Mission Control's Every new batch rule (its internal/people/batch_rule_test.go holds the same string).
// The account box and the signed in join read it, so the box is ticked exactly when the person is on that list.
const batchRule = "c.contact_ok AND (c.signup_page IS NOT NULL OR (c.signed_up_at IS NOT NULL AND c.contact_ok_at IS NOT NULL))"

func TestBatchRuleMatchesMissionControl(t *testing.T) {
	for _, f := range []string{"../../db/queries/account.sql", "../../db/queries/people.sql"} {
		raw, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		if n := strings.Count(string(raw), batchRule); n != 1 {
			t.Errorf("%s holds the Every new batch rule %d times, want 1", f, n)
		}
	}
}
