import { Link } from 'react-router-dom';
import PageHeader from '../components/PageHeader';

export default function HelpPage() {
  return (
    <section className="page route-page" aria-label="帮助与安全">
      <PageHeader title="帮助与安全" backTo="/me" />

      <div className="route-content">
        <p className="route-lead">
          先保证自身安全；平台仅提供同校同行信息撮合，不提供出租车、支付或救援服务。
        </p>

        <section className="route-section">
          <h2 className="route-heading">遇到紧急危险</h2>
          <div className="notice-block warning">
            如有即时危险，请优先前往安全的公共场所，并联系当地紧急服务。以下按钮调用设备拨号。
          </div>
          <div className="plain-list" style={{ marginTop: 10 }}>
            <a className="plain-row" href="tel:110">
              <span className="plain-row-main">
                <span className="plain-row-title">拨打 110</span>
                <span className="plain-row-copy">紧急报警电话</span>
              </span>
              <span className="inline-action">拨号</span>
            </a>
            <a className="plain-row" href="tel:120">
              <span className="plain-row-main">
                <span className="plain-row-title">拨打 120</span>
                <span className="plain-row-copy">医疗急救电话</span>
              </span>
              <span className="inline-action">拨号</span>
            </a>
            <div className="plain-row">
              <span className="plain-row-main">
                <span className="plain-row-title">校园保卫处</span>
                <span className="plain-row-copy">
                  请使用学校官方公布的联系方式；平台不内置校方号码。
                </span>
              </span>
            </div>
          </div>
        </section>

        <section className="route-section">
          <h2 className="route-heading">行程中遇到问题</h2>
          <div className="plain-list">
            <div className="plain-row">
              <span className="plain-row-main">
                <span className="plain-row-title">行程信息不一致</span>
                <span className="plain-row-copy">
                  先在站内核对发起人、目的地和约定时间；不要向陌生人公开个人联系方式。
                </span>
              </span>
            </div>
            <div className="plain-row">
              <span className="plain-row-main">
                <span className="plain-row-title">骚扰、爽约或不当收费</span>
                <span className="plain-row-copy">
                  平台不提供运输、定价或支付服务。请保留必要信息，并按需联系当地部门。
                </span>
              </span>
            </div>
          </div>
        </section>

        <section className="route-section">
          <h2 className="route-heading">隐私与举报</h2>
          <div className="plain-list">
            <div className="plain-row">
              <span className="plain-row-main">
                <span className="plain-row-title">提交举报</span>
                <span className="plain-row-copy">举报提交后进入管理员队列；当前接口尚未接入。</span>
              </span>
            </div>
            <Link className="plain-row" to="/me">
              <span className="plain-row-main">
                <span className="plain-row-title">个人信息导出与账号删除</span>
                <span className="plain-row-copy">在“我的”页面查看数据权利入口。</span>
              </span>
            </Link>
          </div>
        </section>

        <section className="route-section">
          <h2 className="route-heading">使用规则</h2>
          <div className="notice-block">
            校园邀请用户不是正式学籍实名认证。平台不撮合私人车主载客，也不展示其他同学的手机号或社交账号。
            参与者自行确认行程与第三方叫车安排。
          </div>
        </section>

        <Link className="secondary-button" to="/">
          返回同行大厅
        </Link>
      </div>
    </section>
  );
}