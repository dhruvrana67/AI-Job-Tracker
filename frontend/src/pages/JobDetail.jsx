import { useParams } from "react-router-dom";

export default function JobDetail() {
  const { id } = useParams();

  return (
    <div>
      <h1>Job Detail</h1>
      <p>Viewing job ID: {id}</p>
    </div>
  );
}