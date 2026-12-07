# 07 — ĐỀ XUẤT GIAI ĐOẠN TIẾP THEO (VÒNG 2C — BẢO MẬT & TOÀN VẸN DỮ LIỆU)

> **Tình trạng hiện tại:** Đã hoàn tất **Vòng 2B (Nhóm 0)**. Toàn bộ kết quả kiểm thử Baseline và `FIX-02` đang nằm ở working tree cục bộ (chưa `commit`/`push`).  
> **Bước chờ phê duyệt:** **Vòng 2C — Bảo mật & Toàn vẹn dữ liệu**, sau đó mới đến Vòng 2D (Thông luồng khám ngoại trú đầu-cuối).

---

## 1. Phạm vi Đề xuất cho Vòng 2C (Tập trung Bảo mật, Phân quyền & Toàn vẹn Dữ liệu Lõi)

| Hạng mục | Nội dung thực hiện dự kiến | Lý do ưu tiên ở Vòng 2C |
|---|---|---|
| **1. `FIX-01` & Xử lý sự cố Secret GitHub Public** | - Sửa `docker-compose.yml#L202` dùng `${MONGO_INITDB_ROOT_PASSWORD:?Configure...}`.<br>- Xin chỉ thị cụ thể của bạn đối với tệp cục bộ `docs/hospital-key.pem` và phương án thu hồi/xoay vòng các secret từng xuất hiện ở commit cũ (`9198aa3`, `f46d90c`, `2415f5e`). | Loại bỏ rủi ro lộ thông tin xác thực trên kho GitHub Public. |
| **2. `FIX-03` — Chặn tự gán `Priority` ở Hàng chờ** | - Ràng buộc kiểm tra role nhân sự tại `QueueController.IssueTicket` / `QueueService` đối với cờ `IsPregnant`, `IsDisabled`, `HasRevolutionaryMerit`.<br>- Bổ sung test hồi quy cho role `Patient` vs `Triage`/`Receptionist`. | Bịt lỗ hổng người dùng tự đẩy STT lên hàng ưu tiên. |
| **3. `FIX-11` — Toàn vẹn Ký số EMR & Bỏ PIN Hardcoded** | - Chặn ký đè EMR đã ký (`IsDigitallySigned == true`).<br>- Chặn ký khi còn CLS chưa có kết quả (`Pending`).<br>- Yêu cầu nhập & xác thực PIN cá nhân (không gán cứng `'123456'` trên `MedicalRecordsPage` & `examinationService`).<br>- Sửa lỗi truyền `IdentityCardNumber` vào tham số SĐT của FCM alert (`#L536`). | Đảm bảo tính bất biến EMR, chống lộ CCCD, không dùng PIN giả. |
| **4. `FIX-12` — Đồng bộ RBAC Frontend & Backend + Tắt silent fallback** | - Đồng bộ `usePermissions.ts` khớp đúng với Backend `[Authorize]` (Admin, Receptionist, Doctor, Nurse, Pharmacy, Cashier).<br>- Loại bỏ silent fallback `localStorage` tại `billingService`, `accountService`, tránh che giấu lỗi `403`/`400`. | Đảm bảo phân quyền UI phản ánh đúng bảo mật API. |
| **5. `FIX-14`, `FIX-13`, `FIX-15` (Chống dữ liệu gây hiểu nhầm)** | - `FIX-14`: Bỏ tự bịa hồ sơ khám/BHYT giả trong `emrDataBuilder.ts`.<br>- `FIX-13`: Gỡ bỏ hàm `catch` tự sinh mã giả liên thông Cổng Đơn thuốc QG.<br>- `FIX-15`: Loại bỏ `ConfidenceScore` gán cứng (`91`/`88`), sửa gửi ảnh mẫu AI Vision bằng Base64 thực thay URL Unsplash. | Bảo đảm tính trung thực tuyệt đối của dữ liệu lâm sàng và AI trước hội đồng. |
| **6. `TEST-TZ-01` — Sửa lỗi múi giờ bài test QR Check-in** | - Chuẩn hóa ngày khám trong test `Appointments_CheckInWithQr_ShouldUpdateStatusToCompletedInSql` theo `GetVietnamNow().Date` (sau khi rà soát nhất quán giữa DB/API/Test). | Chấm dứt lỗi FAIL vào khung 00:00–06:59 giờ Việt Nam. |

---

## 2. Những Việc Cần Xác nhận Trước Khi Mở Vòng 2C

1. **Về Git Commit cho Vòng 2B:** Bạn có muốn tạo commit riêng cho `FIX-02` (`IsolatedSqlTestConnectionGuard.cs`, `SqlTestIsolationGuardTests.cs`, `RealSqlServerValidationTests.cs`) và/hoặc `docs/thesis-audit/` trước khi bắt đầu Vòng 2C hay giữ ở working tree chờ phê duyệt? *(Trong mọi trường hợp tôi chỉ `commit`/`push` khi có lệnh rõ ràng của bạn.)*
2. **Về tệp `docs/hospital-key.pem` và lịch sử secret cũ trên GitHub:** Bạn muốn xóa/di chuyển `docs/hospital-key.pem` ra khỏi workspace và có thực hiện xoay vòng mật khẩu / làm sạch lịch sử Git không?
3. **Về cấu hình môi trường Vòng 2C:** Cho phép chạy kiểm thử lại trên bộ 110+ Unit/InMemory tests (`DATA_DIR` tạm) và `.\SQLEXPRESS01 -> HospitalAI_TestDB` (`5` SQL tests), đồng thời cho phép `npm run build` (`vite build`) kiểm tra biên dịch Frontend sau khi sửa các tệp `.ts`/`.tsx` của `FIX-11`, `FIX-12`, `FIX-13`, `FIX-14`, `FIX-15`.
4. **Phê duyệt thiết kế trước cho Vòng 2D (`FIX-06`, `FIX-07`, `FIX-04`, `FIX-09`):** Sau khi chốt Vòng 2C, tôi sẽ trình bày phân tích vòng đời `QueueTicket` <-> `Encounter` (`FIX-06`) và `ServiceOrder` <-> `Billing` (`FIX-07`) để bạn chọn phương án trước khi sửa code nghiệp vụ.
