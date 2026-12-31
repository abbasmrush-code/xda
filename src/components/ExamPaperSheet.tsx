import type { A4ExamPage } from '../types';
import { toArabicDigits } from '../lib/researchStructure';

interface ExamPaperSheetProps {
  page: A4ExamPage;
  scale?: number;
}

export function ExamPaperSheet({ page, scale = 1 }: ExamPaperSheetProps) {
  const { exam, questions, startIndex, isFirstPage, isLastPage, pageNumber, totalPages } = page;
  const transformStyle = scale !== 1 ? { transform: `scale(${scale})` } : undefined;

  return (
    <article
      className="a4-sheet a4-sheet-exam"
      style={transformStyle}
    >
      <div className="flex flex-1 flex-col justify-between">
        <div>
          {/* 3-Column Iraqi School Exam Header */}
          {isFirstPage && (
            <>
              <header className="grid grid-cols-3 items-center gap-3 rounded-2xl border-2 border-[#3f4a20] px-4 py-3 text-[13px] leading-[1.6] text-[#111111]">
                {/* Right Column: Ministry, School, Grade */}
                <div className="space-y-0.5 text-right font-bold">
                  <p className="text-[13.5px] font-extrabold text-[#9e1b32]">
                    {exam.ministryName || 'وزارة التربية'}
                  </p>
                  <p dir="auto" className="text-[13px] leading-snug text-[#111111]">
                    {exam.schoolName || 'اسم المدرسة'}
                  </p>
                  <p className="text-[12.5px] text-[#222222]">
                    <span className="text-[#9e1b32]">الصف: </span>
                    <span dir="auto">{exam.grade || '—'}</span>
                  </p>
                </div>

                {/* Center Column: Exam Title, Academic Year, Round */}
                <div className="space-y-0.5 border-x border-[#4a5328] px-2 text-center font-bold">
                  <h1 dir="auto" className="text-[15.5px] font-bold leading-snug text-[#9e1b32]">
                    {exam.examTitle || 'أسئلة الامتحان'}
                  </h1>
                  <p className="text-[12.5px] text-[#222222]">
                    العام الدراسي: {exam.academicYear || '—'}
                  </p>
                  <p className="text-[12.5px] text-[#222222]">
                    الدور: {exam.round}
                  </p>
                </div>

                {/* Left Column: Subject, Date, Time */}
                <div className="space-y-0.5 pr-1 text-right text-[12.5px] font-bold">
                  <p>
                    <span className="text-[#9e1b32]">المادة: </span>
                    <span dir="auto">{exam.subject || '—'}</span>
                  </p>
                  <p>
                    <span className="text-[#9e1b32]">التاريخ: </span>
                    <span dir="ltr" className="inline-block">{exam.examDate?.trim() || '   /   /   '}</span>
                  </p>
                  <p>
                    <span className="text-[#9e1b32]">الوقت: </span>
                    <span dir="auto">{exam.duration || '—'}</span>
                  </p>
                </div>
              </header>

              {/* Note Bar */}
              {exam.note.trim() && (
                <div className="mt-3 rounded-xl border border-[#4a5328] bg-[#f7f2f1] px-4 py-1.5 text-center text-[13.5px] font-bold text-[#2e1116]">
                  {exam.note}
                </div>
              )}
            </>
          )}

          {/* Continuation indicator on subsequent pages */}
          {!isFirstPage && (
            <div className="mb-3 flex items-center justify-between border-b border-[#4a5328] pb-1.5 text-[12.5px] font-bold text-[#3f4a20]">
              <span>تابع أسئلة: {exam.examTitle} ({exam.subject})</span>
              <span>الصف: {exam.grade}</span>
            </div>
          )}

          {/* Questions List */}
          <div className="mt-3 space-y-2.5">
            {questions.length === 0 ? (
              <p className="py-10 text-center text-[15px] text-[#555555]">
                لم تتم إضافة أسئلة بعد. أضف سؤالاً من القائمة الجانبية.
              </p>
            ) : (
              questions.map((q, localIdx) => {
                const qNum = toArabicDigits(startIndex + localIdx + 1);
                const marksLabel = `(${toArabicDigits(q.marks)} درجة)`;
                const cleanItems = (q.items ?? []).filter((item) => item.trim().length > 0);

                return (
                  <section
                    key={q.id}
                    className={`pb-2.5 ${
                      localIdx < questions.length - 1 ? 'border-b border-[#6e774a]' : ''
                    }`}
                  >
                    {/* Question Header + Left Marks */}
                    <div className="flex items-start justify-between gap-3">
                      <p dir="auto" className="flex-1 text-[15.5px] font-bold leading-[1.65] text-[#111111]">
                        <span className="ml-1.5 text-[#9e1b32]">س{qNum}/</span>
                        <span>{q.prompt}</span>
                      </p>
                      <span className="shrink-0 whitespace-nowrap pt-0.5 text-[13.5px] font-bold text-[#9e1b32]">
                        {marksLabel}
                      </span>
                    </div>

                    {/* Question Body by Type */}
                    {q.type === 'two_branches' ? (
                      <div className="mt-1.5 space-y-1 pr-6 text-[14.5px] leading-[1.7] text-[#1b1b1b]">
                        {q.branchA?.trim() && (
                          <p dir="auto">
                            <span className="ml-1.5 font-bold text-[#3f4a20]">أ)</span>
                            {q.branchA}
                          </p>
                        )}
                        {q.branchB?.trim() && (
                          <p dir="auto">
                            <span className="ml-1.5 font-bold text-[#3f4a20]">ب)</span>
                            {q.branchB}
                          </p>
                        )}
                      </div>
                    ) : q.type === 'define' && q.defineLayout === 'inline' ? (
                      <div className="mt-1.5 flex flex-wrap gap-x-6 gap-y-1 pr-6 text-[14.5px] leading-[1.7] text-[#1b1b1b]">
                        {cleanItems.map((term, i) => (
                          <span key={i} dir="auto">
                            <span className="ml-1 font-bold text-[#3f4a20]">
                              {toArabicDigits(i + 1)}-
                            </span>
                            {term}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <ol className="mt-1.5 space-y-1 pr-6 text-[14.5px] leading-[1.7] text-[#1b1b1b]">
                        {cleanItems.map((item, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <span className="shrink-0 font-bold text-[#3f4a20]">
                              {toArabicDigits(i + 1)}-
                            </span>
                            <span dir="auto" className="flex-1">{item}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                );
              })
            )}
          </div>
        </div>

        {/* Footer (Teacher on Left beneath last question + Closing center + Page # bottom-left) */}
        <footer className="mt-4 pt-2">
          {isLastPage && (
            <div className="mb-3 flex justify-end">
              <div className="text-left text-[13.5px] font-bold text-[#1b1b1b]">
                <p className="text-[11.5px] text-[#9e1b32]">معلم/ة المادة</p>
                <p>{exam.teacherName || '—'}</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 items-center border-t border-[#4a5328] pt-2 text-[13px] font-bold text-[#333333]">
            <span />
            <p className="text-center text-[13.5px] text-[#9e1b32]">
              {isLastPage ? exam.closingText || 'تمنياتي لكم بالنجاح والتوفيق' : 'يتبع في الصفحة التالية'}
            </p>
            <p className="text-left font-bold text-[#3f4a20]">
              {toArabicDigits(pageNumber)}/{toArabicDigits(totalPages)}
            </p>
          </div>
        </footer>
      </div>
    </article>
  );
}
