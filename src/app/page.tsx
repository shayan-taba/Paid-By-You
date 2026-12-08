import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Typography from "@mui/material/Typography";

export default function Home() {
  return (
    <Container component="main" maxWidth="md" className="py-16">
      <Typography variant="h3" component="h1" gutterBottom>
        What your MP spends, and what they say about it
      </Typography>
      <Typography className="mb-8" color="text.secondary">
        Official expense figures from Parliamentary Service releases, with voluntary answers from
        MPs&apos; offices shown beside them.
      </Typography>
      <Button href="/office/sign-in" variant="outlined">
        MP office sign-in
      </Button>
    </Container>
  );
}
