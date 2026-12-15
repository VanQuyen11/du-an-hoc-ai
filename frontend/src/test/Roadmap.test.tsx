import { describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import { render, screen } from '@testing-library/react'
import { buildRoadmapData } from '@/lib/roadmap'
import RoadmapPage from '@/pages/RoadmapPage'
import type { AuthContextValue } from '@/features/auth/AuthContext'
import type { CourseWithStructure, LearningProgressRow } from '@/types/database'

const useCoursesMock = vi.fn()
const useProgressMock = vi.fn()

vi.mock('@/features/auth/AuthContext', () => ({
  useAuth: (): AuthContextValue => ({
    session: null,
    user: { id: 'u1', email: 'hocvien@example.com' } as AuthContextValue['user'],
    profile: {
      id: 'u1',
      display_name: 'Học viên',
      role: 'student',
      created_at: '2026-01-01T00:00:00Z',
    },
    isLoading: false,
    signIn: vi.fn(async () => ({ error: null })),
    signOut: vi.fn(async () => {}),
    updatePassword: vi.fn(async () => ({ error: null })),
  }),
}))

vi.mock('@/services/courses', () => ({
  useCoursesWithStructure: () => useCoursesMock(),
}))

vi.mock('@/services/progress', () => ({
  useLearningProgress: () => useProgressMock(),
}))

const SAMPLE_COURSES: CourseWithStructure[] = [
  {
    id: 'c1',
    slug: 'ai-co-ban',
    title: 'AI Cơ bản',
    description: 'Nền tảng trí tuệ nhân tạo',
    level: 'beginner',
    estimated_minutes: 90,
    position: 1,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    modules: [
      {
        id: 'm1',
        course_id: 'c1',
        slug: 'nen-tang',
        title: 'Nền tảng Toán học',
        description: null,
        position: 1,
        lessons: [
          {
            id: 'l1',
            module_id: 'm1',
            slug: 'dai-so-tuyen-tinh',
            title: 'Đại số tuyến tính',
            summary: null,
            objectives: [],
            prerequisites: [],
            content_md: null,
            key_takeaways: [],
            estimated_minutes: 20,
            difficulty: 'beginner',
            position: 1,
          },
          {
            id: 'l2',
            module_id: 'm1',
            slug: 'dao-ham-gradient',
            title: 'Đạo hàm và Gradient',
            summary: null,
            objectives: [],
            prerequisites: ['dai-so-tuyen-tinh'],
            content_md: null,
            key_takeaways: [],
            estimated_minutes: 30,
            difficulty: 'intermediate',
            position: 2,
          },
          {
            id: 'l3',
            module_id: 'm1',
            slug: 'toi-uu-hoa',
            title: 'Tối ưu hóa mô hình',
            summary: null,
            objectives: [],
            prerequisites: ['dao-ham-gradient'],
            content_md: null,
            key_takeaways: [],
            estimated_minutes: 40,
            difficulty: 'advanced',
            position: 3,
          },
        ],
      },
    ],
  },
]

describe('Roadmap computation and page', () => {
  it('tính trạng thái và Bài nên học tiếp dựa trên tiến độ và tiên quyết', () => {
    const progress: LearningProgressRow[] = [
      {
        user_id: 'u1',
        lesson_id: 'l1',
        status: 'completed',
        last_video_seconds: 0,
        updated_at: '2026-12-10T08:00:00Z',
      },
    ]

    const roadmap = buildRoadmapData(SAMPLE_COURSES, progress)
    const nodes = roadmap.courses[0].modules[0].lessons

    expect(nodes[0].status).toBe('completed')
    expect(nodes[1].status).toBe('not_started')
    expect(nodes[1].prerequisitesMet).toBe(true)
    expect(nodes[1].isRecommendedNext).toBe(true)
    expect(nodes[2].prerequisitesMet).toBe(false)
    expect(roadmap.recommendedLesson?.lesson.id).toBe('l2')
  })

  it('bỏ qua bài chưa đủ điều kiện tiên quyết để gợi ý bài tiên quyết trước', () => {
    const reorderedCourses: CourseWithStructure[] = [
      {
        ...SAMPLE_COURSES[0],
        modules: [
          {
            ...SAMPLE_COURSES[0].modules[0],
            lessons: [
              SAMPLE_COURSES[0].modules[0].lessons[1],
              SAMPLE_COURSES[0].modules[0].lessons[0],
            ],
          },
        ],
      },
    ]

    const roadmap = buildRoadmapData(reorderedCourses, [])
    expect(roadmap.recommendedLesson?.lesson.id).toBe('l1')
  })

  it('hiển thị RoadmapPage với liên kết tiên quyết, trạng thái thật và mọi bài đều mở được', () => {
    useCoursesMock.mockReturnValue({
      data: SAMPLE_COURSES,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })
    useProgressMock.mockReturnValue({
      data: [
        {
          user_id: 'u1',
          lesson_id: 'l1',
          status: 'completed',
          last_video_seconds: 0,
          updated_at: '2026-12-10T08:00:00Z',
        },
        {
          user_id: 'u1',
          lesson_id: 'l2',
          status: 'in_progress',
          last_video_seconds: 120,
          updated_at: '2026-12-12T08:00:00Z',
        },
      ] satisfies LearningProgressRow[],
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    })

    render(
      <MemoryRouter>
        <RoadmapPage />
      </MemoryRouter>,
    )

    expect(screen.getByText('Hoàn thành')).toBeInTheDocument()
    expect(screen.getByText('Đang học')).toBeInTheDocument()
    expect(screen.getByText('Chưa học')).toBeInTheDocument()
    expect(screen.getAllByText('Bài nên học tiếp').length).toBeGreaterThanOrEqual(1)

    const prereqLinks = screen.getAllByRole('link', { name: 'Đại số tuyến tính' })
    expect(
      prereqLinks.some(
        (link) =>
          link.getAttribute('href') ===
          '/learn/ai-co-ban/nen-tang/dai-so-tuyen-tinh',
      ),
    ).toBe(true)

    const advancedLink = screen.getByRole('link', { name: 'Tối ưu hóa mô hình' })
    expect(advancedLink).toHaveAttribute(
      'href',
      '/learn/ai-co-ban/nen-tang/toi-uu-hoa',
    )
  })
})
