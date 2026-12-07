# 06 — KIỂM TOÁN TÍCH HỢP TRÍ TUỆ NHÂN TẠO (AI INTEGRATION AUDIT)

> **Tham chiếu:** Commit `590edb2` | Nhánh `audit/post-second-audit-hardening` | Phân cấp bằng chứng: `E1` (Mã nguồn), `E2` (Cấu hình/README).
> **Nguyên tắc:** Không tiết lộ API Key Gemini. Đánh giá đúng ranh giới giữa gọi LLM thật, cơ chế RAG tĩnh, và bộ máy rule-based ngoại tuyến.

---

## 1. Kiến trúc AI thực tế & So sánh với tuyên bố trong tài liệu (`E1`, `E2`)

### 1.1. Tuyên bố tài liệu (`README.md`) vs Thực tế mã nguồn (`E1`, `E2`)

| Nội dung kiểm chứng | Tuyên bố trong `README.md` (`E2`) | Thực tế trong mã nguồn (`E1`) | Kết luận |
| :--- | :--- | :--- | :--- |
| **Chuỗi model Google Gemini** | *"Gemini 1.5 Pro -> Gemini 1.5 Flash -> Offline Engine"* (`README.md#L24, L240`) | `ModelsCascade` tại `ClinicalAIController.cs#L47-L52` và `geminiService.ts#L6-L10` là:<br>`gemini-2.0-flash` -> `gemini-1.5-flash-latest` -> `gemini-flash-latest` (**không dùng dòng `Pro`**) | `PARTIAL` — Cần sửa báo cáo từ Gemini Pro sang chuỗi `gemini-2.0-flash` / `1.5-flash-latest` / `flash-latest`. |
| **RAG Phác đồ / EMR** | *"RAG Phác đồ & Tương tác thuốc"*, bảng SQL `TaiLieuPhacDo` (`README.md#L168`) | **Không có Vector DB, không có Embedding, không truy vấn bảng `TaiLieuPhacDo` (`0` tham chiếu DB)**. Chỉ có hằng số chuỗi mẫu 2 ca bệnh ẩn danh `RAG_EMR_CONTEXT_DATABASE` ở Frontend `geminiService.ts#L74-L90` gắn thêm vào `systemPrompt`. | `SIMULATED` — Cần mô tả là **Prompt Context Injection (ngữ cảnh mẫu gắn tĩnh)**, không phải RAG trên CSDL y tế thực. |
| **Phân tích hình ảnh y khoa** | Gemini Vision đọc ảnh X-Quang, CT, MRI, Xét nghiệm | Gọi Gemini Vision `inline_data` base64 (timeout 25s). **Lỗi thực tế ở UI:** 3 ảnh mẫu (`demoImages` ở `AIAssistantPage.tsx#L190-209`) truyền URL `https://images.unsplash.com/...` làm `ImageBase64` -> Gemini từ chối -> rơi về `BuildOfflineImageAnalysis`. Tự upload file thật mới gửi Base64 thật. | `PARTIAL` (`E1`) |
| **Kiểm tra tương tác thuốc (`/check-drug-interactions`)** | Ứng dụng AI đối chiếu Dược thư Quốc gia | `ClinicalAIController.CheckDrugInteractions#L478-491` **hoàn toàn KHÔNG gọi Gemini**, mà chạy hàm đối chiếu cứng `EvaluateDrugInteractions` gồm đúng **5 cặp thuốc** + `CheckDrugSafety` ở Frontend tự thêm kiểm tra dị ứng Penicillin/Beta-lactam & NSAID (`geminiService.ts#L361-548`). | `SIMULATED` / Rule-based (`E1`) |
| **Nhật ký kiểm toán AI (MongoDB)** | Ghi log toàn bộ prompt/kết quả AI vào MongoDB (`HospitalAI_AI_Logs.AILogs`) | `AILogService.cs` ghi/đọc MongoDB thật qua `POST/GET /api/ailogs`. Prompt và Response bị cắt ngắn ở **500 ký tự** (`ClinicalAIController.cs#L203-204`). | `IMPLEMENTED` (`E1`) |

---

## 2. Phân tích từng chức năng & Luồng xử lý AI (`E1`)

### 2.1. Phân quyền truy cập AI
- Tất cả 3 endpoint lâm sàng trong `ClinicalAIController` (`[Route("api/ai")]`, `#L38-39`) được bảo vệ bởi `[Authorize(Roles = "Doctor,Admin")]`.
- Tuy nhiên trên Web Admin, `MainLayout.tsx#L352` và `AppRoutes.tsx#L139` cũng giới hạn `/ai-assistant` chỉ cho `isAdmin || isDoctor`. Bệnh nhân, Tiếp nhận, Thu ngân, Dược sĩ không có quyền gọi `/api/ai/*` (`403 Forbidden`).

### 2.2. Endpoint 1: Hỏi đáp lâm sàng & Gợi ý ICD-10 (`POST /api/ai/ask`) — `IMPLEMENTED` + Fallback `SIMULATED`
- **Vị trí:** `ClinicalAIController.AskClinicalAI` (`#L66-L191`).
- **Bảo mật & Tiền xử lý (`ClinicalGuardrails.cs#L45-L135`):**
  1. Từ chối prompt rỗng (`400 BadRequest`).
  2. Chặn mẫu `ProhibitedPatterns` (jailbreak như *"ignore previous instructions"*, *"dan mode"*, hoặc câu hỏi lạc đề *"thời tiết hôm nay"*, *"viết mã hack"*, *"bạn là ai"*...).
  3. Kiểm tra `prompt.Length > 20` phải chứa ít nhất 1 từ khóa trong tập `MedicalKeywords` (`#L15-L24`, gồm ~48 từ khóa tiếng Việt/Anh). Nếu vi phạm trả `HTTP 200 OK` với `Success = false` và cảnh báo từ chối (`#L78-L85`).
  4. Khử PII bằng `ClinicalGuardrails.SanitizePII` trên cả `Prompt` và `SystemPrompt` (cắt `SystemPrompt` bổ sung ở tối đa `1500` ký tự, `#L101`).
  5. **Khóa System Instruction (`#L104-L114`):** Luôn đặt `StrictMedicalSystemPrompt` ở vị trí ưu tiên trên cùng (`system_instruction`), chỉ nối thêm `validatedContext` như phần tham khảo.
- **Gọi Google Gemini REST API (`#L130-L173`):**
  - Đọc API Key từ cấu hình `Gemini:ApiKey` hoặc biến môi trường `GEMINI_API_KEY`; kiểm tra điều kiện `apiKey.StartsWith("AIzaSy")` (`#L130`).
  - Timeout HTTP Client: **`15 giây`** (`#L92`).
  - Lặp qua `ModelsCascade` (`gemini-2.0-flash`, `gemini-1.5-flash-latest`, `gemini-flash-latest`). Nếu model đầu trả mã thành công (`200 OK`) và có `candidates[0].content.parts[0].text`, ghi log vào MongoDB và trả `AskClinicalAIResponseDto`.
- **Cơ chế Offline Fallback (`GenerateLocalFallback`, `#L175-L349`):**
  - Nếu thiếu API Key hoặc toàn bộ 3 model lỗi/timeout, chuyển sang hàm nhánh `if/else` từ khóa cố định (hỗ trợ 5 kịch bản mẫu: chào hỏi/tán gẫu, viêm phổi `J18.9`, viêm họng `J02.9`, dạ dày/GERD `K29.7`/`K21.9`, tăng huyết áp `I10`, tương tác thuốc, và mẫu chung) với tên model trả về là `"Hospital AI Local Medical Engine"`.
- **Chi tiết gọi từ Frontend (`geminiService.ts`):**
  - **`askGemini` (`#L130-L220`):** Chạy `sanitizeMedicalPromptForAI` ở trình duyệt, chèn `RAG_EMR_CONTEXT_DATABASE` (2 hồ sơ mẫu tĩnh!) nếu prompt nhắc tới `"bệnh án"`, `"nguyễn văn an"`, `"tóm tắt"`, `"emr"`, `"hồ sơ"`. Nếu gọi API `/api/ai/ask` lỗi mạng, tự rơi về `generateFallbackResponse` trên trình duyệt và gọi `POST /api/ailogs`.
  - **`suggestICD10` (`#L225-L356`):** Gọi `askGemini` yêu cầu trả mảng JSON 3 mã ICD-10 (1 `CHÍNH`, 2 `PHÂN_BIỆT`). Nếu không parse được JSON từ text trả về, rơi về 5 nhánh từ khóa cứng ở client (họng `J02.9`, ho/phổi `J20.9`, huyết áp `I10`, dạ dày `K29.7`, đường huyết `E11.9`). *Lưu ý kỹ thuật:* `suggestICD10` tự gọi thêm `saveAILogToMongo` (`#L340`) dù bên trong `askGemini` -> `/api/ai/ask` đã ghi log vào MongoDB trước đó, gây **ghi log trùng (2 log cho 1 lần gợi ý ICD-10)**.

### 2.3. Endpoint 2: Phân tích hình ảnh y khoa (`POST /api/ai/analyze-image`) — `PARTIAL` (`E1`)
- **Vị trí:** `ClinicalAIController.AnalyzeMedicalImage` (`#L354-L472`) + helpers (`#L493-L565`).
- **Luồng thật:** Cắt tiền tố `data:image/...;base64,`, tạo prompt chuyên khoa chẩn đoán hình ảnh (`#L380-L389`), gọi `ModelsCascade` với timeout **`25 giây`** (`#L365`).
- **Điểm yếu triển khai & Giả lập (`E1`):**
  1. Nếu ảnh là URL ngoài (như 3 `demoImages` Unsplash trên `AIAssistantPage.tsx#L190-209`), trường `ImageBase64` không phải base64 hợp lệ -> gọi Gemini API thất bại -> rơi về `BuildOfflineImageAnalysis` (`#L544-L565`), trả về kết quả X-Quang bình thường (`Z01.8`/`R91`) với **`ConfidenceScore = 88` cố định**.
  2. Ngay cả khi Gemini Vision phân tích thành công ảnh thật tải lên từ máy, hàm trích xuất ở `#L439-L452` **gán cứng `ConfidenceScore = 91`**, cố định `RecommendedNextSteps` thành một câu chung (`"Đối chiếu triệu chứng lâm sàng; làm thêm công thức máu (CBC), CRP..."`), và bóc tách `Findings`/`SuspectedDiagnosis`/`SuggestedICD10`/`SeverityLevel` bằng dò từ khóa đơn giản thay vì ép JSON Schema có cấu trúc từ Gemini!

### 2.4. Endpoint 3: Kiểm tra tương tác thuốc (`POST /api/ai/check-drug-interactions`) — `SIMULATED` / Rule-based (`E1`)
- **Vị trí:** `ClinicalAIController.CheckDrugInteractions` (`#L477-L491`) & `EvaluateDrugInteractions` (`#L568-L680`).
- **Bản chất:** **Hoàn toàn không sử dụng AI/Gemini.** Chỉ kiểm tra 5 quy tắc ghép chuỗi tên thuốc cố định:
  1. `Ciprofloxacin` + `Theophylline / Ibuprofen / Diclofenac` (`HIGH`)
  2. `Clopidogrel / Plavix` + `Omeprazole / Esomeprazole` (`HIGH`)
  3. `Aspirin` + `NSAID / Corticoid` (`HIGH`)
  4. `Enalapril / Lisinopril / Losartan` + `Spironolactone / Kali / Potassium` (`CONTRAINDICATED`)
  5. `Simvastatin / Atorvastatin` + `Clarithromycin / Erythromycin` (`HIGH`)
- Nhận xét: Dù có tham số `PatientAllergies` và `PatientConditions` trong `CheckDrugInteractionsRequestDto`, hàm `EvaluateDrugInteractions` ở Backend **không sử dụng 2 tham số này** (chúng được kiểm tra đơn giản bằng rule phía Frontend trong `geminiService.ts#L455-528` đối với `CheckDrugSafety` khi kê đơn ở `ExaminationsPage`, chứ không phải trên tab *"Ma trận Tương tác Thuốc"* tab 3 của `AIAssistantPage`!).

---

## 3. Đánh giá bảo mật PII, Kiểm soát ảo giác & Trách nhiệm pháp lý (`E1`)

| Cơ chế kiểm soát | Đánh giá thực tế từ mã nguồn (`E1`) | Rủi ro còn lại / Cần lưu ý trong báo cáo |
| :--- | :--- | :--- |
| **Khử danh tính PII/PHI 2 lớp** | **Client** (`aiPrivacySanitizer.ts#L20-114`) + **Server** (`ClinicalGuardrails.SanitizePII#L98-114`) dùng Regex che CCCD (9/12 số), BHYT (`[A-Z]{2}\d{13}`), Email, SĐT Việt Nam, và họ tên/địa chỉ theo tiền tố (`"Bệnh nhân:"`, `"Địa chỉ:"`). | - Nếu người dùng gõ tên riêng **không có tiền tố** `"Bệnh nhân:"` và ngoài danh sách `knownPatientName` (ví dụ trong tab Chat tự do), họ tên không bị che.<br>- Trong `AskClinicalAI`, log lưu `RedactedCategories = new List<string>()` (rỗng) và `PiiRedacted = true` cố định (`#L206-207`) thay vì đếm thực tế những loại PII nào đã bị ẩn. |
| **Guardrails & System Prompt** | `ClinicalGuardrails.ValidateClinicalPrompt` chặn các mẫu prompt injection thông dụng và câu hỏi phi y tế > 20 ký tự; ép sử dụng `StrictMedicalSystemPrompt` yêu cầu chỉ gợi ý (CDSS) và cảnh báo thiếu dữ liệu xét nghiệm. | Danh sách `ProhibitedPatterns` và `MedicalKeywords` là lọc chuỗi tĩnh (dễ lách bằng diễn đạt đồng nghĩa hoặc dưới 20 ký tự như đã thấy trong `GenerateLocalFallback#L229` có nhánh tán gẫu). |
| **Miễn trừ pháp lý (Human-in-the-loop)** | Có cảnh báo trong `ClinicalGuardrails.MedicalDisclaimerNotice`, `AnalyzeMedicalImageResponseDto.Disclaimers`, và hiển thị ở dưới kết quả ảnh trên `AIAssistantPage.tsx#L636`. Mọi gợi ý ICD-10 hay đơn thuốc đều yêu cầu Bác sĩ tự bấm áp dụng (`ExaminationsPage.tsx#L1932`). | Cần diễn đạt rõ trong báo cáo: AI chỉ đóng vai trò **Hệ thống hỗ trợ ra quyết định lâm sàng (CDSS)**, kết quả phân tích ngoại tuyến & tương tác thuốc hiện dùng bộ quy tắc xác định (deterministic rule engine), không thay thế bác sĩ điều trị. |
| **Nhật ký kiểm toán (Audit Log)** | Lưu vào MongoDB `HospitalAI_AI_Logs.AILogs` với `DoctorName`, `UserRole`, `ActionType`, `ModelUsed`, `LatencyMs`, `Status`, `PromptText`, `ResponseText` (cắt 500 ký tự). | Nếu MongoDB ngừng hoạt động, `SaveLogAsync` chỉ ghi warning ra console (`#L214`) mà không chặn phản hồi AI. Ngoài ra, trang `AuditLogPage` cho phép Admin xem 100 bản ghi mới nhất (`AILogService.cs#L49`). |
