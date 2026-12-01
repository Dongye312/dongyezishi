/** 平台服务边界说明,详情页与发布页至少出现一次 */
export default function ServiceNote({ className = '' }: { className?: string }) {
  return (
    <p className={`notice-block ${className}`.trim()}>
      <strong>平台服务范围：</strong>
      平台只负责同校同行撮合。出租车由参与者在第三方平台自行叫取，车费与乘车服务由第三方提供。
    </p>
  );
}