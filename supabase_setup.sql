-- ============================================================================
-- HƯỚNG DẪN CÀI ĐẶT SUPABASE CHO EDUCAM & SMARTBOARD (CHẠY AN TOÀN NHIỀU LẦN)
-- Copy toàn bộ đoạn mã SQL này dán vào mục "SQL Editor" trên Supabase Dashboard
-- rồi nhấn "Run". Đoạn mã đã bao gồm lệnh GRANT quyền cho role 'anon'.
-- ============================================================================

-- 1. Tạo bảng lưu trữ bài nộp học sinh (submissions)
create table if not exists public.submissions (
  id uuid default gen_random_uuid() primary key,
  room_id text not null,
  group_name text not null,
  members text default '',
  image_url text not null,
  storage_path text default '',
  created_at_ms bigint not null,
  created_at timestamptz default now()
);

-- Tạo chỉ mục (Index) tăng tốc truy vấn theo mã phòng và dọn dẹp 24h
create index if not exists idx_submissions_room_id on public.submissions(room_id);
create index if not exists idx_submissions_created_at_ms on public.submissions(created_at_ms);

-- 2. Tạo bảng lưu trạng thái phiên điều khiển từ xa của Giáo viên (room_sessions)
create table if not exists public.room_sessions (
  room_id text primary key,
  passcode text not null,
  layout_mode text default 'single',
  selected_primary_id text default '',
  selected_secondary_id text default '',
  board_states_json text default '{}',
  updated_by text not null,
  updated_at_ms bigint not null
);

-- 3. CẤP QUYỀN TRUY CẬP BẢNG CHO ROLE 'anon' VÀ 'authenticated' (QUAN TRỌNG)
grant usage on schema public to anon, authenticated;
grant all privileges on table public.submissions to anon, authenticated;
grant all privileges on table public.room_sessions to anon, authenticated;
grant all privileges on all sequences in schema public to anon, authenticated;

-- 4. Bật Realtime cho 2 bảng (tự động bỏ qua nếu đã được bật trước đó)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'submissions'
  ) then
    alter publication supabase_realtime add table public.submissions;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_sessions'
  ) then
    alter publication supabase_realtime add table public.room_sessions;
  end if;
end $$;

-- 5. Cấu hình Row Level Security (RLS) cho phép lớp học truy cập không cần đăng nhập
alter table public.submissions enable row level security;
alter table public.room_sessions enable row level security;

drop policy if exists "Cho phep doc bai nop" on public.submissions;
create policy "Cho phep doc bai nop" on public.submissions for select to anon, authenticated using (true);

drop policy if exists "Cho phep hoc sinh gui bai" on public.submissions;
create policy "Cho phep hoc sinh gui bai" on public.submissions for insert to anon, authenticated with check (true);

drop policy if exists "Cho phep giao vien xoa bai" on public.submissions;
create policy "Cho phep giao vien xoa bai" on public.submissions for delete to anon, authenticated using (true);

drop policy if exists "Cho phep doc phien phong hoc" on public.room_sessions;
create policy "Cho phep doc phien phong hoc" on public.room_sessions for select to anon, authenticated using (true);

drop policy if exists "Cho phep tao phien phong hoc" on public.room_sessions;
create policy "Cho phep tao phien phong hoc" on public.room_sessions for insert to anon, authenticated with check (true);

drop policy if exists "Cho phep cap nhat phien phong hoc" on public.room_sessions;
create policy "Cho phep cap nhat phien phong hoc" on public.room_sessions for update to anon, authenticated using (true);

drop policy if exists "Cho phep xoa phien phong hoc" on public.room_sessions;
create policy "Cho phep xoa phien phong hoc" on public.room_sessions for delete to anon, authenticated using (true);

-- 6. Tự động tạo Bucket lưu trữ ảnh "submissions" trên Supabase Storage (Public)
insert into storage.buckets (id, name, public)
values ('submissions', 'submissions', true)
on conflict (id) do nothing;

drop policy if exists "Cho phep xem anh bai lam" on storage.objects;
create policy "Cho phep xem anh bai lam"
on storage.objects for select to anon, authenticated
using ( bucket_id = 'submissions' );

drop policy if exists "Cho phep hoc sinh tai anh len" on storage.objects;
create policy "Cho phep hoc sinh tai anh len"
on storage.objects for insert to anon, authenticated
with check ( bucket_id = 'submissions' );

drop policy if exists "Cho phep xoa anh sau 24h" on storage.objects;
create policy "Cho phep xoa anh sau 24h"
on storage.objects for delete to anon, authenticated
using ( bucket_id = 'submissions' );
