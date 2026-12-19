import { notFound, redirect } from "next/navigation";
import CourseLearningPlayer, {
  type LearnCourseData,
} from "@/components/CourseLearningPlayer";
import InternshipShell from "@/components/InternshipShell";
import { requireRouteAccess } from "@/lib/route-guards";
import { internshipWorkspaceRedirect } from "@/lib/internship-access";
import { getResourceForIntern, resourceProgress } from "@/lib/intern-resources";
import { lessonVideoSrc } from "@/lib/video-embed";

export default async function InternResourcePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ moduleId?: string; lessonId?: string }>;
}) {
  // Signed out: the login page; second sign-in step owed: the MFA page.
  const userId = await requireRouteAccess();
  // Rendered here, so it checks for itself (the dashboard's gate is in the
  // browser): anyone without the workspace goes where they belong.
  const elsewhere = await internshipWorkspaceRedirect(userId);
  if (elsewhere) redirect(elsewhere);

  // A resource from another track (or an unpublished one) is a 404, so a
  // direct link can't be used to read it.
  const resource = await getResourceForIntern(userId, (await params).slug);
  if (!resource) notFound();
  const selected = await searchParams;

  const progress = await resourceProgress(userId, resource);
  const data: LearnCourseData = {
    slug: resource.slug,
    title: resource.title,
    modules: resource.modules.map((module) => ({
      id: module.id,
      title: module.title,
      description: module.description,
      videoUrl: lessonVideoSrc(
        module.videoUrl,
        "resource",
        "module",
        module.id,
      ),
      content: module.content,
      resources: module.materials.map(({ id, title, url }) => ({
        id,
        title,
        url,
      })),
      lessons: module.lessons.map((lesson) => ({
        id: lesson.id,
        title: lesson.title,
        videoUrl: lessonVideoSrc(
          lesson.videoUrl,
          "resource",
          "lesson",
          lesson.id,
        ),
        content: lesson.content,
        resources: lesson.materials.map(({ id, title, url }) => ({
          id,
          title,
          url,
        })),
        complete: progress.completedLessonIds.has(lesson.id),
      })),
    })),
  };

  return (
    <InternshipShell>
      <CourseLearningPlayer
        course={data}
        initialCompletedLessons={progress.completedLessons}
        initialTotalLessons={progress.totalLessons}
        initialProgressPercent={progress.progressPercent}
        itemLabel="Resource"
        backHref="/internship/dashboard/resources"
        lessonsApiPath={`/api/internship/resources/${resource.slug}/lessons`}
        initialModuleId={selected.moduleId}
        initialLessonId={selected.lessonId}
      />
    </InternshipShell>
  );
}
