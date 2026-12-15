import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { OverviewTab } from '@/features/admin/OverviewTab'
import { InvitationsTab } from '@/features/admin/InvitationsTab'
import { UsersTab } from '@/features/admin/UsersTab'
import { LessonsTab } from '@/features/admin/LessonsTab'
import { VideosTab } from '@/features/admin/VideosTab'

export default function AdminPage() {
  return <div className="page-content mx-auto max-w-6xl space-y-6 px-4">
    <h1 className="font-heading text-center text-3xl font-bold text-primary sm:text-4xl">Quản trị</h1>
    <Tabs defaultValue="overview">
      <div className="overflow-x-auto"><TabsList>
        <TabsTrigger value="overview">Tổng quan</TabsTrigger>
        <TabsTrigger value="invitations">Lời mời</TabsTrigger>
        <TabsTrigger value="users">Người dùng</TabsTrigger>
        <TabsTrigger value="lessons">Bài học</TabsTrigger>
        <TabsTrigger value="videos">Video</TabsTrigger>
      </TabsList></div>
      <TabsContent value="overview"><OverviewTab /></TabsContent>
      <TabsContent value="invitations"><InvitationsTab /></TabsContent>
      <TabsContent value="users"><UsersTab /></TabsContent>
      <TabsContent value="lessons"><LessonsTab /></TabsContent>
      <TabsContent value="videos"><VideosTab /></TabsContent>
    </Tabs>
  </div>
}
