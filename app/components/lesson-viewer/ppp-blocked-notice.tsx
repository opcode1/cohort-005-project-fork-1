import { Link } from "react-router";
import { Button } from "~/components/ui/button";
import { MapPin, ShieldAlert } from "lucide-react";
import { COUNTRIES } from "~/lib/ppp";

export function PppBlockedNotice({
  course,
  pppPurchaseCountry,
  pppBlockedCountry,
}: {
  course: { slug: string };
  pppPurchaseCountry: string | null;
  pppBlockedCountry: string | null;
}) {
  const purchaseCountryName = pppPurchaseCountry
    ? (COUNTRIES.find((c) => c.code === pppPurchaseCountry)?.name ??
      pppPurchaseCountry)
    : "your original country";
  const currentCountryName = pppBlockedCountry
    ? (COUNTRIES.find((c) => c.code === pppBlockedCountry)?.name ??
      pppBlockedCountry)
    : "a different country";

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="max-w-md text-center">
        <ShieldAlert className="mx-auto mb-4 size-16 text-amber-500" />
        <h1 className="mb-3 text-2xl font-bold">Access Restricted</h1>
        <p className="mb-4 text-muted-foreground">
          You purchased this course with a Purchasing Power Parity discount
          while in <strong>{purchaseCountryName}</strong>, but you're currently
          accessing from <strong>{currentCountryName}</strong>.
        </p>
        <p className="mb-6 text-sm text-muted-foreground">
          PPP-discounted courses can only be accessed from the country where the
          purchase was made. This helps keep courses affordable for students in
          lower-income regions.
        </p>
        <div className="flex items-center justify-center gap-3">
          <Link to={`/courses/${course.slug}`}>
            <Button variant="outline">
              <MapPin className="mr-2 size-4" />
              Back to Course
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
