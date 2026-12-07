import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "~/db/schema";
import { UserRole } from "~/db/schema";
import { setCurrentUserId, setDevCountry } from "~/lib/session";
import { markdown } from "~/lib/text";
import { createTestDb, seedBaseData, type TestDb } from "~/test/setup";
import {
  getCourseAccess,
  readViewer,
  requireContentAccess,
  requireCourseManager,
  requireInstructor,
  requireLessonAccess,
  requireInstructorOrPlatformAdmin,
  requirePlatformAdmin,
  requireUserId,
  type Viewer,
} from "../index.server";

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
});

// ─── Arrangement ───

function person(name: string, role: UserRole = UserRole.Student) {
  return db
    .insert(schema.users)
    .values({ name, email: `${name.toLowerCase()}@example.com`, role })
    .returning()
    .get();
}

function paidCourse(price: number, pppEnabled = true) {
  return db
    .insert(schema.courses)
    .values({
      title: "Paid",
      slug: "paid",
      description: "Paid",
      salesCopy: markdown("Paid"),
      instructorId: base.instructor.id,
      categoryId: base.category.id,
      status: schema.CourseStatus.Published,
      price,
      pppEnabled,
    })
    .returning()
    .get();
}

function enrol(userId: number, courseId: number) {
  db.insert(schema.enrollments).values({ userId, courseId }).run();
}

function buy(userId: number, courseId: number, country: string | null) {
  db.insert(schema.purchases)
    .values({ userId, courseId, amountPaid: 1000, country })
    .run();
}

function viewer(userId: number | null, country: string | null = null): Viewer {
  return { userId, country };
}

function thrown(act: () => unknown) {
  try {
    act();
  } catch (error) {
    return error;
  }
  throw new Error("expected it to throw");
}

const status = (code: number) =>
  expect.objectContaining({ init: { status: code } });

// ─── Who may do what on a course ───

describe("getCourseAccess", () => {
  it("gives a signed-out viewer nothing", () => {
    expect(getCourseAccess(db, viewer(null), base.course.id)).toEqual({
      userId: null,
      isPlatformAdmin: false,
      isOwningInstructor: false,
      canManageCourse: false,
      enrolled: false,
      pppBlocked: false,
      pppBlockedCountry: null,
      pppPurchaseCountry: null,
      canViewContent: false,
    });
  });

  it("treats a session naming a user who doesn't exist as signed out", () => {
    const access = getCourseAccess(db, viewer(9999), base.course.id);
    expect(access.userId).toBeNull();
    expect(access.canViewContent).toBe(false);
  });

  it("lets an enrolled Student see the content but not manage the course", () => {
    enrol(base.user.id, base.course.id);
    expect(
      getCourseAccess(db, viewer(base.user.id), base.course.id)
    ).toMatchObject({
      userId: base.user.id,
      enrolled: true,
      canViewContent: true,
      canManageCourse: false,
    });
  });

  it("keeps an unenrolled Student out of the content", () => {
    expect(
      getCourseAccess(db, viewer(base.user.id), base.course.id)
    ).toMatchObject({
      enrolled: false,
      canViewContent: false,
    });
  });

  it("makes the owning Instructor a Course Manager without an Enrollment", () => {
    expect(
      getCourseAccess(db, viewer(base.instructor.id), base.course.id)
    ).toMatchObject({
      isOwningInstructor: true,
      canManageCourse: true,
      canViewContent: true,
      enrolled: false,
    });
  });

  it("keeps another Instructor out of a course they don't own", () => {
    const other = person("Other", UserRole.Instructor);
    expect(getCourseAccess(db, viewer(other.id), base.course.id)).toMatchObject(
      {
        isOwningInstructor: false,
        canManageCourse: false,
        canViewContent: false,
      }
    );
  });

  it("makes a Platform Admin a Course Manager of every course", () => {
    const admin = person("Admin", UserRole.Admin);
    expect(getCourseAccess(db, viewer(admin.id), base.course.id)).toMatchObject(
      {
        isPlatformAdmin: true,
        isOwningInstructor: false,
        canManageCourse: true,
        canViewContent: true,
      }
    );
  });

  it("takes ownership away from an owner demoted to Student", () => {
    db.update(schema.users)
      .set({ role: UserRole.Student })
      .where(eq(schema.users.id, base.instructor.id))
      .run();
    expect(
      getCourseAccess(db, viewer(base.instructor.id), base.course.id)
    ).toMatchObject({
      isOwningInstructor: false,
      canManageCourse: false,
      canViewContent: false,
    });
  });

  it("makes nobody a manager of a course that doesn't exist", () => {
    const admin = person("Admin", UserRole.Admin);
    expect(getCourseAccess(db, viewer(admin.id), 9999).canManageCourse).toBe(
      false
    );
  });
});

describe("purchasing-power country", () => {
  it("blocks a Student who bought at a discount and is now in another country", () => {
    const course = paidCourse(10000);
    enrol(base.user.id, course.id);
    buy(base.user.id, course.id, "IN");
    expect(
      getCourseAccess(db, viewer(base.user.id, "US"), course.id)
    ).toMatchObject({
      enrolled: true,
      pppBlocked: true,
      pppBlockedCountry: "US",
      pppPurchaseCountry: "IN",
      canViewContent: false,
    });
  });

  it("lets them in from the country they bought in", () => {
    const course = paidCourse(10000);
    enrol(base.user.id, course.id);
    buy(base.user.id, course.id, "IN");
    expect(
      getCourseAccess(db, viewer(base.user.id, "IN"), course.id).canViewContent
    ).toBe(true);
  });

  it("lets them in when their country is unknown", () => {
    const course = paidCourse(10000);
    enrol(base.user.id, course.id);
    buy(base.user.id, course.id, "IN");
    expect(
      getCourseAccess(db, viewer(base.user.id, null), course.id).pppBlocked
    ).toBe(false);
  });

  it("never restricts a full-price purchase", () => {
    const course = paidCourse(10000);
    enrol(base.user.id, course.id);
    buy(base.user.id, course.id, "US");
    expect(
      getCourseAccess(db, viewer(base.user.id, "IN"), course.id).pppBlocked
    ).toBe(false);
  });

  it("never restricts a course with PPP turned off", () => {
    const course = paidCourse(10000, false);
    enrol(base.user.id, course.id);
    buy(base.user.id, course.id, "IN");
    expect(
      getCourseAccess(db, viewer(base.user.id, "US"), course.id).pppBlocked
    ).toBe(false);
  });

  it("never restricts a free course", () => {
    enrol(base.user.id, base.course.id);
    buy(base.user.id, base.course.id, "IN");
    expect(
      getCourseAccess(db, viewer(base.user.id, "US"), base.course.id).pppBlocked
    ).toBe(false);
  });

  it("exempts a Course Manager", () => {
    const admin = person("Admin", UserRole.Admin);
    const course = paidCourse(10000);
    enrol(admin.id, course.id);
    buy(admin.id, course.id, "IN");
    expect(
      getCourseAccess(db, viewer(admin.id, "US"), course.id)
    ).toMatchObject({
      pppBlocked: false,
      canViewContent: true,
    });
  });
});

// ─── Guards ───

describe("requireUserId", () => {
  it("returns the signed-in user's id", () => {
    expect(requireUserId(viewer(base.user.id))).toBe(base.user.id);
  });

  it("throws 401 when signed out", () => {
    expect(thrown(() => requireUserId(viewer(null)))).toEqual(status(401));
  });
});

describe("requireContentAccess", () => {
  it("returns the access of someone who may see the content", () => {
    enrol(base.user.id, base.course.id);
    expect(
      requireContentAccess(db, viewer(base.user.id), base.course.id).enrolled
    ).toBe(true);
  });

  it("throws 401 when signed out, or signed in as a user who doesn't exist", () => {
    expect(
      thrown(() => requireContentAccess(db, viewer(null), base.course.id))
    ).toEqual(status(401));
    expect(
      thrown(() => requireContentAccess(db, viewer(9999), base.course.id))
    ).toEqual(status(401));
  });

  it("throws 403 when they may not see the content", () => {
    expect(
      thrown(() =>
        requireContentAccess(db, viewer(base.user.id), base.course.id)
      )
    ).toEqual(status(403));
  });
});

describe("requireCourseManager", () => {
  it("returns the access of the owning Instructor", () => {
    expect(
      requireCourseManager(db, viewer(base.instructor.id), base.course.id)
        .isOwningInstructor
    ).toBe(true);
  });

  it("throws 401 when signed out, or signed in as a user who doesn't exist", () => {
    expect(
      thrown(() => requireCourseManager(db, viewer(null), base.course.id))
    ).toEqual(status(401));
    expect(
      thrown(() => requireCourseManager(db, viewer(9999), base.course.id))
    ).toEqual(status(401));
  });

  it("throws 403 for an enrolled Student", () => {
    enrol(base.user.id, base.course.id);
    expect(
      thrown(() =>
        requireCourseManager(db, viewer(base.user.id), base.course.id)
      )
    ).toEqual(status(403));
  });
});

describe("requireCourseManager on a missing course", () => {
  it("throws 404, even for a Platform Admin", () => {
    const admin = person("Admin", UserRole.Admin);
    expect(
      thrown(() => requireCourseManager(db, viewer(admin.id), 9999))
    ).toEqual(status(404));
  });

  it("still throws 401 first when signed out", () => {
    expect(thrown(() => requireCourseManager(db, viewer(null), 9999))).toEqual(
      status(401)
    );
  });
});

describe("requireLessonAccess", () => {
  function lesson(courseId: number) {
    const module = db
      .insert(schema.modules)
      .values({ courseId, title: "Module", position: 0 })
      .returning()
      .get();
    return db
      .insert(schema.lessons)
      .values({ moduleId: module.id, title: "Lesson", position: 0 })
      .returning()
      .get();
  }

  it("returns the access and the lesson's course for an enrolled Student", () => {
    const { id } = lesson(base.course.id);
    enrol(base.user.id, base.course.id);
    expect(requireLessonAccess(db, viewer(base.user.id), id)).toMatchObject({
      courseId: base.course.id,
      canViewContent: true,
    });
  });

  it("lets a Course Manager in without an Enrollment", () => {
    const { id } = lesson(base.course.id);
    expect(
      requireLessonAccess(db, viewer(base.instructor.id), id).canManageCourse
    ).toBe(true);
  });

  it("throws 401 when signed out", () => {
    const { id } = lesson(base.course.id);
    expect(thrown(() => requireLessonAccess(db, viewer(null), id))).toEqual(
      status(401)
    );
  });

  it("throws 404 for a lesson that doesn't exist", () => {
    expect(
      thrown(() => requireLessonAccess(db, viewer(base.user.id), 9999))
    ).toEqual(status(404));
  });

  it("throws 403 for a lesson in a course they aren't enrolled on", () => {
    const { id } = lesson(base.course.id);
    expect(
      thrown(() => requireLessonAccess(db, viewer(base.user.id), id))
    ).toEqual(status(403));
  });

  it("throws 403 for a Student blocked by PPP", () => {
    const course = paidCourse(10000);
    const { id } = lesson(course.id);
    enrol(base.user.id, course.id);
    buy(base.user.id, course.id, "IN");
    expect(
      thrown(() => requireLessonAccess(db, viewer(base.user.id, "US"), id))
    ).toEqual(status(403));
  });
});

describe("requirePlatformAdmin", () => {
  it("lets a Platform Admin in", () => {
    const admin = person("Admin", UserRole.Admin);
    expect(requirePlatformAdmin(db, viewer(admin.id))).toEqual({
      userId: admin.id,
    });
  });

  it("throws 401 when signed out", () => {
    expect(thrown(() => requirePlatformAdmin(db, viewer(null)))).toEqual(
      status(401)
    );
  });

  it("throws 403 for an Instructor, a Student, or a user who doesn't exist", () => {
    for (const id of [base.instructor.id, base.user.id, 9999]) {
      expect(thrown(() => requirePlatformAdmin(db, viewer(id)))).toEqual(
        status(403)
      );
    }
  });
});

describe("requireInstructor", () => {
  it("lets an Instructor in", () => {
    expect(requireInstructor(db, viewer(base.instructor.id))).toEqual({
      userId: base.instructor.id,
    });
  });

  it("throws 401 when signed out", () => {
    expect(thrown(() => requireInstructor(db, viewer(null)))).toEqual(
      status(401)
    );
  });

  it("throws 403 for a Platform Admin or a Student: only Instructors create courses", () => {
    const admin = person("Admin", UserRole.Admin);
    for (const id of [admin.id, base.user.id]) {
      expect(thrown(() => requireInstructor(db, viewer(id)))).toEqual(
        status(403)
      );
    }
  });
});

describe("requireInstructorOrPlatformAdmin", () => {
  it("lets an Instructor in", () => {
    expect(
      requireInstructorOrPlatformAdmin(db, viewer(base.instructor.id))
    ).toEqual({
      userId: base.instructor.id,
      isPlatformAdmin: false,
    });
  });

  it("lets a Platform Admin in", () => {
    const admin = person("Admin", UserRole.Admin);
    expect(requireInstructorOrPlatformAdmin(db, viewer(admin.id))).toEqual({
      userId: admin.id,
      isPlatformAdmin: true,
    });
  });

  it("throws 401 when signed out", () => {
    expect(
      thrown(() => requireInstructorOrPlatformAdmin(db, viewer(null)))
    ).toEqual(status(401));
  });

  it("throws 403 for a Student, or a user who doesn't exist", () => {
    expect(
      thrown(() => requireInstructorOrPlatformAdmin(db, viewer(base.user.id)))
    ).toEqual(status(403));
    expect(
      thrown(() => requireInstructorOrPlatformAdmin(db, viewer(9999)))
    ).toEqual(status(403));
  });
});

// ─── Reading the request ───

async function requestWith(
  session: (request: Request) => Promise<string>,
  headers: Record<string, string> = {}
) {
  const setCookie = await session(new Request("http://test/"));
  const cookie = setCookie.split(";")[0];
  return new Request("http://test/", {
    headers: { Cookie: cookie, ...headers },
  });
}

describe("readViewer", () => {
  it("reads nobody and no country from a bare request", async () => {
    expect(await readViewer(new Request("http://test/"))).toEqual({
      userId: null,
      country: null,
    });
  });

  it("reads the signed-in user and the Cloudflare country header", async () => {
    const request = await requestWith((r) => setCurrentUserId(r, 7), {
      "CF-IPCountry": "in",
    });
    expect(await readViewer(request)).toEqual({ userId: 7, country: "IN" });
  });

  it("prefers the DevUI country over the header", async () => {
    const request = await requestWith((r) => setDevCountry(r, "br"), {
      "CF-IPCountry": "IN",
    });
    expect((await readViewer(request)).country).toBe("BR");
  });

  it("treats Cloudflare's unknown country as unknown", async () => {
    const request = new Request("http://test/", {
      headers: { "CF-IPCountry": "XX" },
    });
    expect((await readViewer(request)).country).toBeNull();
  });
});
