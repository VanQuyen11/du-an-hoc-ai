import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { OverviewTab } from './OverviewTab'
import { InvitationsTab } from './InvitationsTab'
import { UsersTab } from './UsersTab'
import { LessonsTab } from './LessonsTab'
import { VideosTab } from './VideosTab'
import { GroupsTab } from './GroupsTab'
import { AiTab } from './AiTab'

export default function AdminPanel() {
  return <div className="page-content mx-auto max-w-6xl space-y-6 px-4">
    <h1 className="font-heading text-center text-3xl font-bold text-primary sm:text-4xl">Quản trị</h1>
    <Tabs defaultValue="overview">
      <div className="overflow-x-auto"><TabsList>
        <TabsTrigger value="overview">Tổng quan</TabsTrigger>
        <TabsTrigger value="invitations">Lời mời</TabsTrigger>
        <TabsTrigger value="users">Người dùng</TabsTrigger>
        <TabsTrigger value="lessons">Bài học</TabsTrigger>
        <TabsTrigger value="videos">Video</TabsTrigger>
        <TabsTrigger value="groups">Nhóm</TabsTrigger>
        <TabsTrigger value="ai">AI</TabsTrigger>
      </TabsList></div>
      <TabsContent value="overview"><OverviewTab /></TabsContent>
      <TabsContent value="invitations"><InvitationsTab /></TabsContent>
      <TabsContent value="users"><UsersTab /></TabsContent>
      <TabsContent value="lessons"><LessonsTab /></TabsContent>
      <TabsContent value="videos"><VideosTab /></TabsContent>
      <TabsContent value="groups"><GroupsTab /></TabsContent>
      <TabsContent value="ai"><AiTab /></TabsContent>
    </Tabs>
  </div>
}
